import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword } from "@/lib/password";
import { ApiError, NO_STORE, withTransaction } from "@/server/api";
import { personName } from "@/server/employer-changes";
import { hashInvitation } from "@/server/invitations";
import { readJson } from "@/server/request-body";
import { isTrustedRequestOrigin } from "@/server/security";

export const runtime = "nodejs";

const schema = z.object({ token: z.string().min(40).max(100), password: z.string().min(12).max(128), name: personName.optional() });
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

/** The link came by mail, so using it also confirms the address. It works once. */
export async function POST(request: Request) {
  if (!isTrustedRequestOrigin(request)) return json({ error: "Ungültiger Request-Ursprung." }, 403);
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return json({ error: "Das Passwort muss 12 bis 128 Zeichen lang sein, ein Name mindestens 2." }, 400);
  try {
    const redeemed = await withTransaction(async (client) => {
      const invitation = (await client.query("DELETE FROM account_invitations WHERE token_hash = $1 AND expires_at > now() RETURNING user_id", [hashInvitation(parsed.data.token)])).rows[0];
      // An account that already has a password must not get a second one through an old link.
      if (!invitation || (await client.query("SELECT 1 FROM account WHERE user_id = $1 AND provider_id = 'credential'", [invitation.user_id])).rowCount) return false;
      // The employer has entered the name; everyone else does it here. Failing keeps the invitation.
      if (!parsed.data.name && (await client.query("SELECT 1 FROM app_users WHERE id = $1 AND employer_from IS NULL", [invitation.user_id])).rowCount) throw new ApiError("Bitte gib deinen Namen an.", 400);
      await client.query("INSERT INTO account (id, account_id, provider_id, user_id, password) VALUES ($1, $1, 'credential', $2, $3)", [invitation.user_id, invitation.user_id, await hashPassword(parsed.data.password)]);
      await client.query("UPDATE app_users SET email_verified = true, name = CASE WHEN employer_from IS NULL THEN $2 ELSE name END, updated_at = now() WHERE id = $1", [invitation.user_id, parsed.data.name ?? ""]);
      return true;
    });
    return redeemed ? json({ success: true }) : json({ error: "Dieser Link ist abgelaufen oder wurde schon verwendet. Bitte um eine neue Einladung." }, 410);
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message }, error.status);
    console.error("[Zeitlotse] Einladung konnte nicht eingelöst werden:", error instanceof Error ? error.message : "unbekannt");
    return json({ error: "Dein Passwort konnte nicht gespeichert werden. Bitte versuche es erneut." }, 500);
  }
}
