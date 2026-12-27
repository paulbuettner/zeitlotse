import { z } from "zod";
import { assertAdmin } from "@/server/admin";
import { adminReadRoute, adminWriteRoute } from "@/server/admin-api";
import { audit, withTransaction } from "@/server/api";
import { getBackups, MAX_NAMES, requestBackup } from "@/server/backups";

export const runtime = "nodejs";

export const GET = adminReadRoute("Backups konnten nicht geladen werden.", () => getBackups());

const password = z.object({ currentPassword: z.string().min(1).max(128) });

async function request(userId: string, action: string, names?: string[]) {
  await withTransaction(async (client) => {
    await assertAdmin(client, userId);
    await audit(client, userId, { action, entityType: "installation", details: names && { names } });
    // Last, because it cannot be rolled back.
    await requestBackup(names);
  });
  return getBackups();
}

export const POST = adminWriteRoute({ schema: password, invalid: "Bitte gib dein aktuelles Passwort ein.", failed: "Backup konnte nicht gestartet werden." },
  ({ userId }) => request(userId, "admin.backup_requested"));

export const DELETE = adminWriteRoute({ schema: password.extend({ names: z.array(z.string().max(150)).min(1).max(MAX_NAMES) }), invalid: "Bitte wähle 1 bis " + MAX_NAMES + " Backups aus und gib dein aktuelles Passwort ein.", failed: "Backups konnten nicht gelöscht werden." },
  ({ userId, value }) => request(userId, "admin.backups_deleted", value.names));
