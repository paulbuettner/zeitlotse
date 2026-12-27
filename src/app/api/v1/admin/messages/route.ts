import { z } from "zod";
import { accountIdSchema } from "@/lib/account-id";
import { assertAdmin } from "@/server/admin";
import { adminReadRoute, adminWriteRouteWithoutPassword } from "@/server/admin-api";
import { enqueueMessage, listMessages, messageChannels } from "@/server/admin-messages";
import { audit, withTransaction } from "@/server/api";

export const runtime = "nodejs";

export const GET = adminReadRoute("Nachrichten konnten nicht geladen werden.", () => listMessages());

const schema = z.object({
  id: z.uuid(),
  // One line, because it becomes the subject of the mail.
  title: z.string().trim().min(1).max(100).regex(/^\P{Cc}*$/u),
  // Push services and ntfy take about 4000 bytes.
  body: z.string().transform((text) => text.replace(/\r\n?/g, "\n").trim()).pipe(z.string().min(1).max(1000).regex(/^(?:\P{Cc}|[\n\t])*$/u)),
  channels: z.array(z.enum(messageChannels)).min(1).max(messageChannels.length),
  userIds: z.array(accountIdSchema).min(1).max(1000).nullable(),
});

export const POST = adminWriteRouteWithoutPassword({ schema, invalid: "Bitte fülle Betreff (höchstens 100 Zeichen) und Nachricht (höchstens 1000 Zeichen) aus und wähle Empfänger und mindestens einen Weg.", failed: "Nachricht konnte nicht verschickt werden." },
  async ({ userId, value }) => {
    await withTransaction(async (client) => {
      await assertAdmin(client, userId);
      const recipients = await enqueueMessage(client, value);
      if (recipients !== null) await audit(client, userId, { action: "admin.message_sent", entityType: "message", entityId: value.id, details: { title: value.title, channels: value.channels, recipients, everyone: !value.userIds } });
    });
    return listMessages();
  });
