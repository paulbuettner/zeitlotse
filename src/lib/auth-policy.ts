import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware, getIP, getSessionFromCtx, isAPIError } from "better-auth/api";
import { pool } from "@/lib/db-pool";
import { getRuntimeSmtpConfig } from "@/server/admin-settings";
import { AttemptLimiter } from "@/server/attempt-limiter";
import { endPushOfSessions } from "@/server/push";
import { getEmployerStatus, isManaged } from "@/server/employer";
import { hasRecentConfirmation } from "@/server/confirmation";
import { passwordChecks } from "@/server/reauth";

const FIFTEEN_MINUTES = 15 * 60_000;
/** Failed password logins per account and client IP, so that a stranger who knows the address cannot lock out its owner. */
const passwordFailures = new AttemptLimiter(20, FIFTEEN_MINUTES);
/** The same for the account as a whole, against guessing from many addresses. Passkeys stay available. */
const accountFailures = new AttemptLimiter(100, FIFTEEN_MINUTES);
/** E-mail codes per account. Each code allows five guesses, so this also bounds OTP guessing. */
const emailCodes = new AttemptLimiter(5, FIFTEEN_MINUTES);

const EMAIL_CODE_PATHS = new Set(["/two-factor/send-otp", "/two-factor/verify-otp"]);
const CODE_PATHS = new Set(["/two-factor/send-otp", "/two-factor/verify-otp", "/two-factor/verify-totp", "/two-factor/verify-backup-code"]);
const MFA_CHANGE_PATHS = new Set(["/two-factor/enable", "/two-factor/verify-totp", "/two-factor/verify-otp", "/two-factor/disable"]);

/** Better Auth checks the current password here. They share the limit of `confirmPassword`. */
const PASSWORD_CHECK_PATHS = new Set(["/change-password", "/two-factor/enable", "/two-factor/disable", "/two-factor/generate-backup-codes", "/two-factor/get-totp-uri"]);

const PASSKEY_CHANGE_PATHS = new Set(["/passkey/generate-register-options", "/passkey/verify-registration", "/passkey/delete-passkey"]);

export async function hasVerifiedTotp(userId: string): Promise<boolean> {
  const result = await pool.query("SELECT 1 FROM two_factor WHERE user_id = $1 AND verified", [userId]);
  return Boolean(result.rowCount);
}

function accountKey(body: unknown): string | null {
  const email = body && typeof body === "object" ? (body as { email?: unknown }).email : undefined;
  return typeof email === "string" ? email.trim().toLowerCase().slice(0, 320) : null;
}

const clientKey = (key: string, ctx: Parameters<typeof getSessionFromCtx>[0]) => key + "|" + (ctx.headers && getIP(ctx.headers, ctx.context.options) || "");

/** All other devices were signed out. This one may have got a new session in place of the previous one. */
async function keepPushOf({ user, session }: { user: { id: string }; session: { id: string } }, previousId?: string) {
  if (previousId) await pool.query("UPDATE push_subscriptions SET session_id = $3 WHERE user_id = $1 AND session_id = $2", [user.id, previousId, session.id]);
  await endPushOfSessions(pool, user.id, { keep: session.id });
}

/**
 * Must be registered after the two-factor plugin, because it narrows that plugin's response.
 * Failures are recognised with isAPIError, never with instanceof: a body of the wrong shape is refused with another class and would count as success.
 */
export function authPolicy() {
  return {
    id: "zeitlotse-policy",
    hooks: {
      before: [
        {
          matcher: (ctx) => ctx.path === "/sign-in/email",
          handler: createAuthMiddleware(async (ctx) => {
            const key = accountKey(ctx.body);
            if (!key) return;
            const client = clientKey(key, ctx);
            if (passwordFailures.isBlocked(client) || accountFailures.isBlocked(key)) {
              throw new APIError("TOO_MANY_REQUESTS", { message: "Zu viele fehlgeschlagene Anmeldungen für dieses Konto. Versuche es in 15 Minuten erneut oder nutze einen Passkey." });
            }
            // Counted before the slow check, so that parallel guesses cannot all slip through.
            passwordFailures.record(client);
            accountFailures.record(key);
          }),
        },
        {
          // The browser ends its subscription as well, but its push service may be out of reach right then.
          matcher: (ctx) => ctx.path === "/sign-out",
          handler: createAuthMiddleware(async (ctx) => {
            const session = await getSessionFromCtx(ctx);
            if (session) await pool.query("DELETE FROM push_subscriptions WHERE user_id = $1 AND session_id = $2", [session.user.id, session.session.id]);
          }),
        },
        {
          matcher: (ctx) => ctx.path === "/sign-up/email" || ctx.path === "/update-user",
          handler: createAuthMiddleware(async (ctx) => {
            const { name, image, email } = (ctx.body ?? {}) as Record<string, unknown>;
            if (name !== undefined && (typeof name !== "string" || name.trim().length < 2 || name.length > 100 || /\p{C}/u.test(name))) throw new APIError("BAD_REQUEST", { message: "Der Name muss 2 bis 100 Zeichen lang sein und darf keine Steuerzeichen enthalten." });
            if (typeof email === "string" && email.length > 255) throw new APIError("BAD_REQUEST", { message: "Die E-Mail-Adresse ist zu lang." });
            if (typeof image === "string" && image.length > 0) throw new APIError("BAD_REQUEST", { message: "Profilbilder werden nicht unterstützt." });
          }),
        },
        {
          matcher: (ctx) => ctx.path === "/update-user",
          handler: createAuthMiddleware(async (ctx) => {
            const session = await getSessionFromCtx(ctx);
            if (session && await isManaged(session.user.id)) throw new APIError("FORBIDDEN", { message: "Dein Arbeitgeber verwaltet deinen Namen. Änderungen nimmt er vor." });
          }),
        },
        {
          // Without it, whoever knows the password could set up their own second factor and see the staff's data.
          matcher: (ctx) => ctx.path === "/two-factor/disable",
          handler: createAuthMiddleware(async (ctx) => {
            const session = await getSessionFromCtx(ctx);
            const status = session && await getEmployerStatus(session.user.id);
            if (status?.admin && status.mode === "employer") throw new APIError("FORBIDDEN", { message: "Im Arbeitgebermodus brauchen Administratoren einen zweiten Faktor. Er lässt sich deshalb nicht abschalten." });
          }),
        },
        {
          // Without mail delivery the codes never arrive and the account is locked out.
          matcher: (ctx) => ctx.path === "/two-factor/enable",
          handler: createAuthMiddleware(async (ctx) => {
            if ((ctx.body as { method?: unknown } | undefined)?.method === "otp" && !(await getRuntimeSmtpConfig())) throw new APIError("BAD_REQUEST", { message: "E-Mail-Codes sind nicht möglich, weil kein E-Mail-Versand eingerichtet ist." });
          }),
        },
        {
          // Otherwise a stolen session could guess the password.
          matcher: (ctx) => PASSWORD_CHECK_PATHS.has(ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx) => {
            const session = await getSessionFromCtx(ctx);
            if (!session) return;
            if (passwordChecks.isBlocked(session.user.id)) throw new APIError("TOO_MANY_REQUESTS", { message: "Zu viele falsche Passworteingaben. Versuche es in 15 Minuten erneut." });
            passwordChecks.record(session.user.id);
          }),
        },
        {
          // A passkey outlives a password change, so a stolen session alone must not be able to add one, nor to remove the owner's.
          matcher: (ctx) => PASSKEY_CHANGE_PATHS.has(ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx) => {
            const session = await getSessionFromCtx(ctx);
            if (session && !hasRecentConfirmation(session.session.id)) throw new APIError("FORBIDDEN", { message: "Bitte bestätige zuerst dein aktuelles Passwort." });
          }),
        },
        {
          // The app never offers it. A trusted device would skip the second factor for 30 days without appearing anywhere.
          matcher: (ctx) => CODE_PATHS.has(ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx) => {
            if ((ctx.body as { trustDevice?: unknown } | undefined)?.trustDevice) throw new APIError("BAD_REQUEST", { message: "Geräte lassen sich nicht vom zweiten Faktor ausnehmen." });
          }),
        },
        {
          // An authenticator app must not be bypassable with mailbox access alone.
          matcher: (ctx) => EMAIL_CODE_PATHS.has(ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx) => {
            const cookie = ctx.context.createAuthCookie("two_factor");
            const challenge = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
            const verification = challenge ? await ctx.context.internalAdapter.findVerificationValue(challenge) : null;
            // Without a login challenge a signed-in session may ask for codes too.
            const userId = verification?.value ?? (await getSessionFromCtx(ctx))?.user.id;
            if (!userId) return;
            if (verification && await hasVerifiedTotp(userId)) {
              throw new APIError("FORBIDDEN", { message: "Für dieses Konto ist eine Authenticator-App eingerichtet. Verwende deren Code oder einen Recovery-Code." });
            }
            if (ctx.path !== "/two-factor/send-otp") return;
            if (emailCodes.isBlocked(userId)) {
              throw new APIError("TOO_MANY_REQUESTS", { message: "Zu viele E-Mail-Codes angefordert. Versuche es in 15 Minuten erneut." });
            }
            emailCodes.record(userId);
          }),
        },
      ],
      after: [
        {
          matcher: (ctx) => PASSWORD_CHECK_PATHS.has(ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx) => {
            if (isAPIError(ctx.context.returned)) return;
            const session = ctx.context.session ?? await getSessionFromCtx(ctx);
            if (session) passwordChecks.clear(session.user.id);
          }),
        },
        {
          matcher: (ctx) => ctx.path === "/sign-in/email",
          handler: createAuthMiddleware(async (ctx) => {
            const key = accountKey(ctx.body);
            const returned = ctx.context.returned as { twoFactorRedirect?: boolean; twoFactorMethods?: string[] } | APIError | undefined;
            const failed = isAPIError(returned);
            // This error comes after the right password. Others, e.g. for a foreign origin, come before it is checked.
            if (key && (!failed || returned.body?.code === "EMAIL_NOT_VERIFIED")) {
              passwordFailures.clear(clientKey(key, ctx));
              accountFailures.clear(key);
            }
            if (failed) return;
            if (returned?.twoFactorRedirect && returned.twoFactorMethods?.includes("totp")) {
              return ctx.json({ ...returned, twoFactorMethods: returned.twoFactorMethods.filter((method) => method !== "otp") });
            }
          }),
        },
        {
          // Sessions opened before an MFA change must not outlive it.
          matcher: (ctx) => MFA_CHANGE_PATHS.has(ctx.path ?? ""),
          handler: createAuthMiddleware(async (ctx) => {
            if (isAPIError(ctx.context.returned)) return;
            // Without a previous session cookie this is a login challenge, not a settings change.
            const previous = await ctx.getSignedCookie(ctx.context.authCookies.sessionToken.name, ctx.context.secret);
            if (!previous) return;
            // An app added to e-mail codes keeps the session. Asking for its QR code changes nothing yet.
            const current = ctx.context.newSession ?? (ctx.path === "/two-factor/enable" ? null : await getSessionFromCtx(ctx));
            if (!current) return;
            await pool.query("DELETE FROM session WHERE user_id = $1 AND token <> $2", [current.user.id, current.session.token]);
            // Also ends devices trusted before this was refused, and logins still waiting for their code.
            await pool.query("DELETE FROM verification WHERE value = $1", [current.user.id]);
            await keepPushOf(current, ctx.context.session?.session.id);
          }),
        },
        {
          // Without a new session the other devices were not signed out.
          matcher: (ctx) => ctx.path === "/change-password",
          handler: createAuthMiddleware(async (ctx) => {
            if (ctx.context.newSession && !isAPIError(ctx.context.returned)) await keepPushOf(ctx.context.newSession, ctx.context.session?.session.id);
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin;
}
