import { randomUUID } from "node:crypto";
import { z } from "zod";
import { accountCode } from "@/lib/account-code";
import { applyAccountDefaults } from "@/server/account-defaults";
import { assertAdmin } from "@/server/admin";
import { adminWriteRoute } from "@/server/admin-api";
import { getRuntimeSmtpConfig } from "@/server/admin-settings";
import { ApiError, audit, withTransaction } from "@/server/api";
import { getOperationMode } from "@/server/employer";
import { EMAIL_TAKEN, isDuplicate, personEmail } from "@/server/employer-changes";
import { createInvitation, trySendInvitation } from "@/server/invitations";

export const runtime = "nodejs";

const schema = z.object({ email: personEmail, currentPassword: z.string().min(1).max(128) });

/** Invites someone to a private account of their own. The same address again renews an invitation that is still open. */
export const POST = adminWriteRoute({ schema, invalid: "Bitte gib eine gültige E-Mail-Adresse an.", failed: "Die Einladung konnte nicht angelegt werden." }, async ({ userId: adminId, value: { email } }) => {
  if (!await getRuntimeSmtpConfig()) throw new ApiError("Für Einladungen ist der E-Mail-Versand nötig. Richte ihn zuerst unter Administration → E-Mail-Versand ein.");
  const { userId, token } = await withTransaction(async (client) => {
    await assertAdmin(client, adminId);
    if (await getOperationMode(client) === "employer") throw new ApiError("Im Arbeitgebermodus legst du Konten unter „Mitarbeitende“ an.");
    const open = (await client.query(
      "SELECT id FROM app_users u WHERE lower(email) = $1 AND employer_from IS NULL AND locked_at IS NULL AND NOT email_verified AND NOT EXISTS (SELECT 1 FROM account WHERE user_id = u.id) FOR UPDATE", [email],
    )).rows[0] as { id: string } | undefined;
    const id = open?.id ?? randomUUID();
    if (!open) {
      // The person enters their name with the password; until then the address stands in for it.
      try { await client.query("INSERT INTO app_users (id, name, email, email_verified) VALUES ($1, $2, $2, false)", [id, email]); }
      catch (error) { throw isDuplicate(error) ? new ApiError(EMAIL_TAKEN) : error; }
      await applyAccountDefaults(client, id);
    }
    await audit(client, adminId, { action: "admin.user_invite", entityType: "account", entityId: id });
    return { userId: id, token: await createInvitation(client, id) };
  });
  return { success: true, code: accountCode(userId), mailSent: await trySendInvitation(userId, token) };
});
