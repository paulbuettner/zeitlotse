import { z } from "zod";
import { ApiError, audit, postRoute, withUserTransaction, writeRoute } from "@/server/api";
import { deleteNtfy, renewTopic, saveNtfy, suggestTopic } from "@/server/ntfy";
import { parsePublicUrl } from "@/server/public-fetch";
import { confirmPassword } from "@/server/reauth";

export const runtime = "nodejs";

const schema = z.object({
  // Only the bare address: ntfy accepts messages at its root.
  server: z.string().max(300).transform((value) => parsePublicUrl(value)).refine((url) => url !== null && url.pathname === "/" && !url.search).transform((url) => url!.origin),
  topic: z.string().regex(/^[\w-]{1,64}$/),
  token: z.string().regex(/^[\w-]{1,200}$/).optional(),
  currentPassword: z.string().min(1).max(128),
});

/** Unlike a browser, this receiver stays when all devices are signed out. A stolen session alone must not add one. */
export const POST = postRoute({ employees: true, schema, invalid: "Bitte prüfe die Angaben. Der Server braucht eine öffentliche https-Adresse ohne Port und Pfad, das Thema darf nur Buchstaben, Ziffern, _ und - enthalten.", failed: "ntfy konnte nicht eingerichtet werden." }, async ({ userId, value: { currentPassword, ...target } }) => {
  const confirmed = await confirmPassword(userId, currentPassword);
  if (confirmed === "blocked") throw new ApiError("Zu viele falsche Passworteingaben. Versuche es in 15 Minuten erneut.", 429);
  if (confirmed === "invalid") throw new ApiError("Das aktuelle Passwort ist falsch.", 403);
  await withUserTransaction(userId, async (client) => {
    await saveNtfy(client, userId, target);
    await audit(client, userId, { action: "notifications.ntfy_enabled", entityType: "push_subscription" });
  });
  return { body: { ntfy: { server: target.server, topic: target.topic } }, status: 201 };
});

/** Draws a new topic, e.g. after somebody else learned the old one. It never comes from the request, so no password is needed. */
export const PATCH = writeRoute({ employees: true, schema: z.object({}), invalid: "Ungültige Anfrage.", failed: "Das Thema konnte nicht geändert werden." }, async ({ client, userId }) => {
  const target = await renewTopic(client, userId);
  if (!target) throw new ApiError("ntfy ist nicht eingerichtet.", 404);
  await audit(client, userId, { action: "notifications.ntfy_topic_renewed", entityType: "push_subscription" });
  return { body: { ntfy: { server: target.server, topic: target.topic } } };
});

export const DELETE = writeRoute({ employees: true, schema: z.object({}), invalid: "Ungültige Anfrage.", failed: "ntfy konnte nicht entfernt werden." }, async ({ client, userId }) => {
  await deleteNtfy(client, userId);
  await audit(client, userId, { action: "notifications.ntfy_disabled", entityType: "push_subscription" });
  return { body: { success: true, ntfySuggestion: suggestTopic() } };
});
