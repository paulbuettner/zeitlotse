import { headers } from "next/headers";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { auth, pool } from "@/lib/auth";
import { isOtherAccount } from "@/lib/page-account";
import { ApiError, NO_STORE, serverError } from "@/server/api";
import { confirmPassword } from "@/server/reauth";
import { readJson } from "@/server/request-body";
import { isTrustedRequestOrigin } from "@/server/security";

export async function requireAdminApi(): Promise<{ userId: string } | null> {
  const sent = await headers();
  const session = await auth.api.getSession({ headers: sent });
  // Also when another administrator has signed in since the page was opened.
  if (!session || isOtherAccount(sent, session.user.id)) return null;
  const result = await pool.query(
    "SELECT role FROM app_users WHERE id = $1 AND locked_at IS NULL",
    [session.user.id],
  );
  if (result.rows[0]?.role !== "admin") return null;
  return { userId: session.user.id };
}

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });
const failure = (userId: string, request: Request, error: unknown, message: string) =>
  error instanceof ApiError ? json({ error: error.message }, error.status) : serverError(userId, request, error, message);

export function adminReadRoute(failed: string, handler: (context: { userId: string; query: URLSearchParams }) => Promise<unknown>) {
  return async (request: Request): Promise<Response> => {
    const admin = await requireAdminApi();
    if (!admin) return json({ error: "Admin-Berechtigung erforderlich." }, 403);
    try { return json(await handler({ userId: admin.userId, query: new URL(request.url).searchParams })); }
    catch (error) { return failure(admin.userId, request, error, failed); }
  };
}

type Options<S> = { schema: S; invalid: string; failed: string };
type Handler<S extends z.ZodType> = (context: { userId: string; value: z.infer<S> }) => Promise<unknown>;

/** Origin, admin role, validation and the current password: a stolen session alone changes nothing. */
export const adminWriteRoute = <S extends z.ZodType<{ currentPassword: string }>>(options: Options<S>, handler: Handler<S>) =>
  writeRoute(options, handler, (value) => value.currentPassword);

/** Only for actions that change neither accounts nor settings. */
export const adminWriteRouteWithoutPassword = <S extends z.ZodType>(options: Options<S>, handler: Handler<S>) => writeRoute(options, handler);

function writeRoute<S extends z.ZodType>(options: Options<S>, handler: Handler<S>, password?: (value: z.infer<S>) => string) {
  return async (request: Request): Promise<Response> => {
    if (!isTrustedRequestOrigin(request)) return json({ error: "Ungültiger Request-Ursprung." }, 403);
    const admin = await requireAdminApi();
    if (!admin) return json({ error: "Admin-Berechtigung erforderlich." }, 403);
    const parsed = options.schema.safeParse(await readJson(request));
    if (!parsed.success) return json({ error: options.invalid }, 400);
    if (password) {
      const confirmation = await confirmPassword(admin.userId, password(parsed.data));
      if (confirmation === "blocked") return json({ error: "Zu viele falsche Passworteingaben. Versuche es in 15 Minuten erneut." }, 429);
      if (confirmation === "invalid") return json({ error: "Das aktuelle Passwort ist falsch." }, 403);
    }
    // Changes check once more inside their transaction with assertAdmin; this covers the rest, e.g. mails.
    if (!await requireAdminApi()) return json({ error: "Admin-Berechtigung erforderlich." }, 403);
    try { return json(await handler({ userId: admin.userId, value: parsed.data })); }
    catch (error) { return failure(admin.userId, request, error, options.failed); }
  };
}
