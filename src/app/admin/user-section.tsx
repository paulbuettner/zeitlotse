import { useEffect, useState } from "react";
import { Field, secondaryButton, Section } from "@/app/settings/ui";
import { apiFetch, errorText, refreshed } from "@/lib/api-client";

type User = { id: string; code: string; role: "admin" | "user"; locked: boolean; verified: boolean; invited: boolean; secured: boolean; createdMonth: string; self: boolean };
type Action = "lock" | "unlock" | "make_admin" | "make_user" | "sign_out" | "delete";

const actions: Record<Action, { label: string; done: string; question?: string }> = {
  sign_out: { label: "Überall abmelden", done: "abgemeldet" },
  lock: { label: "Sperren", done: "gesperrt", question: "Das Konto wird überall abgemeldet und kann sich nicht mehr anmelden. Die Daten bleiben erhalten." },
  unlock: { label: "Entsperren", done: "entsperrt" },
  make_admin: { label: "Zum Administrator machen", done: "zum Administrator gemacht", question: "Administratoren können Server-Einstellungen ändern, Updates starten und Konten verwalten." },
  make_user: { label: "Adminrechte entziehen", done: "zum normalen Konto gemacht" },
  delete: { label: "Löschen", done: "gelöscht", question: "Alle Zeiten, Abwesenheiten und Einstellungen dieses Kontos werden endgültig gelöscht. Das lässt sich nicht rückgängig machen." },
};
const employerQuestions: Partial<Record<Action, string>> = {
  make_admin: "Administratoren sehen und verwalten die Zeiten, Salden und Abwesenheiten aller Mitarbeitenden, ändern Server-Einstellungen und starten Updates. Alle Mitarbeitenden sehen die Ernennung in ihrem Protokoll.",
  delete: "Alle Zeiten, Abwesenheiten und das Zugriffsprotokoll dieses Kontos werden endgültig gelöscht. Als Arbeitgeber musst du Arbeitszeitnachweise in der Regel mehrere Jahre aufbewahren. Sichere sie vorher als PDF und prüfe deine Fristen.",
};
const button = "rounded-lg border border-[var(--line)] px-3 py-2 text-xs font-semibold disabled:opacity-40";
const loadUsers = () => apiFetch<User[]>("/api/v1/admin/users");

export function UserSection({ employer }: { employer: boolean }) {
  const [users, setUsers] = useState<User[]>([]);
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  useEffect(() => { loadUsers().then(setUsers, (error: unknown) => setMessage(errorText(error))); }, []);

  async function act(user: User, action: Action) {
    const { label, done } = actions[action];
    const question = (employer && employerQuestions[action]) || actions[action].question;
    if (question && !window.confirm(label + ": Konto " + user.code + "\n\n" + question)) return;
    setBusy(true);
    setMessage("");
    try {
      await apiFetch("/api/v1/admin/users", { method: "POST", body: { userId: user.id, action, currentPassword: password } });
      setUsers(await loadUsers());
      setMessage("Konto " + user.code + " wurde " + done + ".");
    } catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }

  async function invite(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const { code, mailSent } = await apiFetch<{ code: string; mailSent: boolean }>("/api/v1/admin/invitations", { method: "POST", body: { email, currentPassword: password } });
      if (mailSent) setEmail("");
      setMessage((mailSent ? "Einladung verschickt. Kontokennung: " + code + "." : "Die Einladung konnte nicht verschickt werden. Prüfe den E-Mail-Versand und lade die Adresse danach noch einmal ein.") + await refreshed(loadUsers().then(setUsers)));
    } catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }

  return (
    <Section title="Nutzerverwaltung" id="users">
      <p className="mt-1 text-sm text-[var(--muted)]">{employer ? "Diese Liste zeigt nur Kennungen. Welche Kennung zu wem gehört, steht unter „Mitarbeitende“. Weitere Administratoren, zum Beispiel aus der Personalabteilung, ernennst du hier." : "Du siehst bewusst keine Namen, E-Mail-Adressen oder Arbeitszeiten. Jede Person findet ihre Kontokennung in den eigenen Einstellungen und kann sie dir nennen."}</p>
      {users.length > 0 && <p className="mt-3 text-sm font-semibold">{users.length === 1 ? "1 Konto" : users.length + " Konten"}</p>}
      <div className="mt-4 grid sm:max-w-sm"><Field label="Dein aktuelles Passwort für Änderungen" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></div>
      {!employer && <form onSubmit={invite} className="mt-4">
        <h3 className="font-bold">Person einladen</h3>
        <p className="mt-1 text-sm text-[var(--muted)]">Sie bekommt eine E-Mail mit einem Link und legt Namen und Passwort selbst fest. Das geht auch, wenn die Registrierung geschlossen ist. Der Link gilt sieben Tage; lädst du dieselbe Adresse noch einmal ein, ersetzt ein neuer den alten.</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <div className="grid w-full sm:max-w-sm"><Field label="E-Mail-Adresse" type="email" required maxLength={255} autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} /></div>
          <button disabled={busy || !password} className={secondaryButton}>Einladung senden</button>
        </div>
      </form>}
      {message && <p role="status" className="mt-4 rounded-xl border border-[var(--line)] p-3 text-sm">{message}</p>}
      <ul className="mt-4 divide-y divide-[var(--line)] text-sm">
        {users.map((user) => (
          <li key={user.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span>
              <strong className="tabular-nums">{user.code}</strong>{user.self && " (du)"} · {user.role === "admin" ? "Administrator" : "Nutzer"}{user.locked && <strong className="text-red-600"> · Gesperrt</strong>}
              <span className="mt-1 block text-xs text-[var(--muted)]">Angelegt {user.createdMonth.slice(5)}/{user.createdMonth.slice(0, 4)} · {user.invited ? "Eingeladen, noch nicht angemeldet" : "E-Mail " + (user.verified ? "bestätigt" : "nicht bestätigt")} · {user.secured ? "Zusätzlicher Anmeldeschutz aktiv" : "Ohne zusätzlichen Anmeldeschutz"}</span>
            </span>
            {!user.self && (
              <span className="flex flex-wrap gap-2">
                {(["sign_out", user.locked ? "unlock" : "lock", user.role === "admin" ? "make_user" : "make_admin", "delete"] as Action[]).map((action) => (
                  <button key={action} disabled={busy || !password} onClick={() => void act(user, action)} className={button + (action === "delete" ? " text-red-600" : "")}>{actions[action].label}</button>
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}
