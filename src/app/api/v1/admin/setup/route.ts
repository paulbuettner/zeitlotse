import { z } from "zod";
import { assertAdmin } from "@/server/admin";
import { saveAdminSettings } from "@/server/admin-settings";
import { postRoute, withTransaction } from "@/server/api";

export const runtime = "nodejs";

/** Puts the assistant aside. It asks for no password, because it changes no setting; saving uses /admin/config. */
export const POST = postRoute({ schema: z.object({}), invalid: "Ungültige Anfrage.", failed: "Das konnte nicht gespeichert werden." }, async ({ userId }) => {
  await withTransaction(async (client) => {
    await assertAdmin(client, userId);
    await saveAdminSettings(client, { setup_completed: "true" }, userId, ["setupCompleted"]);
  });
  return { body: { success: true } };
});
