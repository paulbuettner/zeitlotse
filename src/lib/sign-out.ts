import { currentPushSubscription } from "@/lib/push";
import { clearClockActions } from "@/lib/offline-queue";
import { clearClientDiagnostics } from "@/lib/diagnostics";

/** Ends the session and removes what belongs to this account locally: error reports and push messages. */
export async function signOutAndClear(): Promise<void> {
  // Without the auth client, which every page would load just for this.
  const response = await fetch("/api/auth/sign-out", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
  if (!response?.ok) throw new Error("Abmeldung fehlgeschlagen. Bitte Verbindung prüfen und erneut versuchen.");
  await clearAccountTraces();
}

async function clearAccountTraces(): Promise<void> {
  clearClientDiagnostics();
  // The next person at this browser must not get messages for this account. The server has already forgotten the device.
  await currentPushSubscription().then((subscription) => subscription?.unsubscribe()).catch(() => undefined);
}

/** After the account is gone, its waiting bookings can never be sent either. */
export async function clearDeletedAccount(userId: string): Promise<void> {
  await clearAccountTraces();
  await clearClockActions(userId).catch(() => undefined);
}
