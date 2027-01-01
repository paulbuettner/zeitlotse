import { z } from "zod";
import { ApiError, postRoute } from "@/server/api";
import { AttemptLimiter } from "@/server/attempt-limiter";
import { getNtfy, sendNtfy } from "@/server/ntfy";

export const runtime = "nodejs";
const tests = new AttemptLimiter(10, 15 * 60_000);

export const POST = postRoute({ employees: true, schema: z.object({}), invalid: "Ungültige Anfrage.", failed: "Die Testnachricht konnte nicht gesendet werden." }, async ({ userId }) => {
  const ntfy = await getNtfy(userId);
  if (!ntfy) throw new ApiError("ntfy ist nicht eingerichtet.", 404);
  if (tests.isBlocked(userId)) throw new ApiError("Zu viele Testnachrichten. Versuche es in 15 Minuten erneut.", 429);
  tests.record(userId);
  await sendNtfy(ntfy.stored, { title: "Zeitlotse", body: "Benachrichtigungen über ntfy funktionieren.", look: { tags: ["compass"], priority: 3 } }).catch(({ responseCode: status }: { responseCode?: number }) => {
    // Never says why a server is out of reach: that would tell which names exist in the network of this server.
    throw new ApiError(status === 401 || status === 403 ? "Der ntfy-Server erlaubt das Senden an dieses Thema nicht. Prüfe das Zugriffstoken und seine Rechte."
      : status === 429 ? "Der ntfy-Server nimmt gerade keine weiteren Nachrichten an. Versuche es später erneut."
      : status ? "Der ntfy-Server hat die Nachricht abgelehnt (HTTP " + status + "). Prüfe die Adresse."
      : "Der ntfy-Server ist nicht erreichbar. Prüfe die Adresse und ob dieser Server ins Internet darf. Adressen in privaten Netzen sind nicht möglich.", 502);
  });
  return { body: { success: true } };
});
