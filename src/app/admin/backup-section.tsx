import { useCallback, useEffect, useState } from "react";
import { Field, Hint, primaryButton, secondaryButton, Section } from "@/app/settings/ui";
import { apiFetch, errorText } from "@/lib/api-client";
import type { BackupJob, BackupOverview } from "@/server/backups";

const jobTexts: Record<BackupJob, string> = {
  idle: "",
  requested: "Auftrag gesendet. Der Server beginnt gleich …",
  running: "Der Server arbeitet. Läuft gerade ein anderes Backup oder ein Update, wartet er darauf.",
  success: "Der letzte Auftrag war erfolgreich.",
  failed: "Der letzte Auftrag ist fehlgeschlagen. Ursache auf dem Server ansehen: journalctl -u zeitlotse-backup-request",
  unresponsive: "Der Backup-Dienst auf dem Server reagiert nicht. Prüfe ihn mit: systemctl status zeitlotse-backup-request.path",
};
const active = (job?: BackupJob) => job === "requested" || job === "running";
const size = (bytes: number) => bytes < 1_000_000 ? Math.max(1, Math.round(bytes / 1000)).toLocaleString("de-DE") + " KB" : (bytes / 1_000_000).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " MB";

export function BackupSection({ timezone }: { timezone: string }) {
  const [data, setData] = useState<BackupOverview | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const when = (value: string) => new Date(value).toLocaleString("de-DE", { timeZone: timezone, dateStyle: "medium", timeStyle: "short" }) + " Uhr";
  const job = data?.job;
  const backups = data?.backups;
  const lastBackup = data?.lastAt ? "Letztes Backup: " + when(data.lastAt) + "." : "";

  const load = useCallback(() => apiFetch<BackupOverview>("/api/v1/admin/backups").then(setData), []);
  useEffect(() => { load().catch((reason: unknown) => setError(errorText(reason))); }, [load]);
  useEffect(() => {
    if (!active(job)) return;
    const timer = window.setInterval(() => { load().catch(() => undefined); }, 3000);
    return () => window.clearInterval(timer);
  }, [job, load]);

  async function send(method: "POST" | "DELETE", names?: string[]) {
    setBusy(true);
    setError("");
    try {
      setData(await apiFetch<BackupOverview>("/api/v1/admin/backups", { method, body: names ? { currentPassword: password, names } : {} }));
      setPassword("");
      setSelected([]);
    } catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  }
  const remove = (event: React.FormEvent) => {
    event.preventDefault();
    if (window.confirm((selected.length === 1 ? "Dieses Backup" : selected.length + " Backups") + " endgültig löschen? Das lässt sich nicht rückgängig machen.")) void send("DELETE", selected);
  };

  return (
    <Section title="Backups" id="backups">
      {data && (data.overdue
        ? <p role="alert" className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Seit mehr als 36 Stunden gab es kein automatisches Backup. {lastBackup} Ursache auf dem Server ansehen: <code className="select-all">journalctl -u zeitlotse-backup</code></p>
        : <p className="mt-2 text-sm">{data.automatic ? "Automatische Backups sind eingeschaltet." : "Automatische Backups sind nicht eingerichtet."} {lastBackup}</p>)}
      {data && !backups && <p className="mt-3 text-sm text-[var(--muted)]">{data.automatic ? "Damit du Backups hier ansehen, erstellen und löschen kannst, führe" : "Für ein tägliches Backup und die Verwaltung hier führe"} einmalig auf dem Server im Zeitlotse-Verzeichnis aus: <code className="select-all">sudo bash scripts/enable-auto-backup.sh</code></p>}
      {data && job && jobTexts[job] && <p role="status" className="mt-4 rounded-xl border border-[var(--line)] p-3 text-sm">{jobTexts[job]}{data.jobAt && <span className="mt-1 block text-xs text-[var(--muted)]">{when(data.jobAt)}</span>}</p>}
      {backups && <form onSubmit={remove} className="mt-4">
        {backups.length ? <ul className="max-h-96 divide-y divide-[var(--line)] overflow-y-auto rounded-xl border border-[var(--line)] text-sm">
          {backups.map((backup, index) => <li key={backup.name}>
            <label className="flex min-h-11 items-start gap-3 p-3">
              <input type="checkbox" disabled={index === 0 || busy || active(job)} checked={selected.includes(backup.name)} onChange={(event) => setSelected(event.target.checked ? [...selected, backup.name] : selected.filter((name) => name !== backup.name))} className="mt-1" />
              <span className="min-w-0"><strong>{when(backup.createdAt)}</strong> · {size(backup.bytes)}{backup.name.startsWith("zeitlotse-update-") && " · vor einem Update"}{index === 0 && " · neuestes, bleibt erhalten"}
                <span className="block break-all text-xs text-[var(--muted)]">{backup.name}</span></span>
            </label>
          </li>)}
        </ul> : <Hint>Es gibt noch keine Backups.</Hint>}
        {selected.length > 0 && <div className="mt-4 grid sm:max-w-sm"><Field label="Dein aktuelles Passwort zum Löschen" type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></div>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={busy || active(job)} onClick={() => void send("POST")} className={primaryButton}>Backup jetzt erstellen</button>
          {selected.length > 0 && <button disabled={busy || active(job)} className={secondaryButton}>Ausgewählte löschen ({selected.length})</button>}
        </div>
        <p className="mt-3 text-xs text-[var(--muted)]">Alle Backups liegen verschlüsselt auf dem Server im Ordner <code>backups</code>. Kopiere sie zusätzlich auf ein anderes Gerät. Zurückspielen geht nur dort: <code className="select-all">bash scripts/restore.sh backups/DATEINAME</code></p>
      </form>}
      {error && <p role="alert" className="mt-4 rounded-xl border border-[var(--line)] p-3 text-sm">{error}</p>}
    </Section>
  );
}
