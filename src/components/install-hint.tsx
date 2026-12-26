import { useState, useSyncExternalStore } from "react";
import { secondaryButton } from "@/app/settings/ui";
import { isAppleMobile, isInstalled } from "@/lib/install";

const STORAGE_KEY = "zeitlotse-install-hint";

function wanted(): boolean {
  if (!isAppleMobile() || isInstalled() || !window.isSecureContext) return false;
  // Without storage the hint could never be put away for good.
  try { return !window.localStorage.getItem(STORAGE_KEY); } catch { return false; }
}

/** Safari has no installation dialog a page could open, so the overview explains the steps once per device. */
export function InstallHint() {
  const visible = useSyncExternalStore(() => () => undefined, wanted, () => false);
  const [dismissed, setDismissed] = useState(false);
  if (!visible || dismissed) return null;
  return (
    <section aria-labelledby="install-hint" className="mb-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 text-sm">
      <h2 id="install-hint" className="text-base font-bold">Zeitlotse zum Home-Bildschirm hinzufügen?</h2>
      <p className="mt-1 text-[var(--muted)]">Dann öffnet es sich wie eine App. In Safari geht das so:</p>
      <ol className="mt-3 list-decimal space-y-1 pl-5">
        <li>Tippe auf <strong>Teilen</strong> (Quadrat mit Pfeil nach oben). Siehst du es nicht, tippe zuerst auf die drei Punkte neben der Adresse.</li>
        <li>Scrolle nach unten und tippe auf <strong>Zum Home-Bildschirm</strong>.</li>
        <li>Tippe auf <strong>Hinzufügen</strong>.</li>
      </ol>
      <button type="button" onClick={() => {
        try { window.localStorage.setItem(STORAGE_KEY, "dismissed"); } catch { /* Then it returns with the next visit. */ }
        setDismissed(true);
      }} className={"mt-4 " + secondaryButton}>Nicht mehr anzeigen</button>
    </section>
  );
}
