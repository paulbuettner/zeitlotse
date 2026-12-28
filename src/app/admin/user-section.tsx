import { useEffect, useState } from "react";
import { Field, Hint, primaryButton, secondaryButton, Section } from "@/app/settings/ui";
import { apiFetch, errorText, refreshed } from "@/lib/api-client";

type User = { id: string; code: string; role: "admin" | "user"; locked: boolean; verified: boolean; invited: boolean; secured: boolean; createdMonth: string; self: boolean };
type Action = "lock" | "unlock" | "make_admin" | "make_user" | "sign_out" | "delete";

const actions: Record<Action, { label: string; done: string; text: string; question?: string; password?: true }> = {
  sign_out: { label: "Überall abmelden", done: "abgemeldet", text: "Beendet alle Sitzungen" },
  lock: { label: "Sperren", done: "gesperrt", text: "Keine Anmeldung mehr, Daten bleiben", question: "Das Konto wird überall abgemeldet und kann sich nicht mehr anmelden. Die Daten bleiben erhalten." },
  unlock: { label: "Entsperren", done: "entsperrt", text: "Anmeldung wieder erlauben" },
  make_admin: { label: "Zum Administrator machen", done: "zum Administrator gemacht", text: "Zugriff auf die Administration geben", question: "Administratoren können Server-Einstellungen ändern, Updates starten und Konten verwalten.", password: true },
  make_user: { label: "Adminrechte entziehen", done: "zum normalen Konto gemacht", text: "Zurück zum normalen Konto", question: "Das Konto hat danach keinen Zugriff mehr auf die Administration. Die eigenen Daten bleiben erhalten." },
  delete: { label: "Löschen", done: "gelöscht", text: "Konto mit allen Daten entfernen", question: "Alle Zeiten, Abwesenheiten und Einstellungen dieses Kontos werden endgültig gelöscht. Das lässt sich nicht rückgängig machen.", password: true },
};
const employerQuestions: Partial<Record<Action, string>> = {
  make_admin: "Administratoren sehen und verwalten die Zeiten, Salden und Abwesenheiten aller Mitarbeitenden, ändern Server-Einstellungen und starten Updates. Alle Mitarbeitenden sehen die Ernennung in ihrem Protokoll.",
  delete: "Alle Zeiten, Abwesenheiten und das Zugriffsprotokoll dieses Kontos werden endgültig gelöscht. Als Arbeitgeber musst du Arbeitszeitnachweise in der Regel mehrere Jahre aufbewahren. Sichere sie vorher als PDF und prüfe deine Fristen.",
};
const filters: Array<{ label: string; match: (user: User) => boolean }> = [
  { label: "Alle", match: () => true },
  { label: "Administratoren", match: (user) => user.role === "admin" },
  { label: "Eingeladen", match: (user) => user.invited },
  { label: "Gesperrt", match: (user) => user.locked },
  { label: "Ohne Anmeldeschutz", match: (user) => !user.secured },
];
const plain = (code: string) => code.replace(/[^0-9a-z]/gi, "").toUpperCase();
const loadUsers = () => apiFetch<User[]>("/api/v1/admin/users");

const badgeColors = { neutral: "bg-slate-100 text-slate-700", good: "bg-emerald-50 text-emerald-700", warning: "bg-amber-50 text-amber-800", danger: "bg-red-50 text-red-800" };
const Badge = ({ color = "neutral", children }: { color?: keyof typeof badgeColors; children: React.ReactNode }) =>
  <span className={"rounded-full px-2.5 py-1 text-xs font-semibold " + badgeColors[color]}>{children}</span>;

export function UserSection({ employer }: { employer: boolean }) {
  const [users, setUsers] = useState<User[]>([]);
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState(0);
  const [open, setOpen] = useState<{ id: string; action?: Action } | null>(null);
  useEffect(() => { loadUsers().then(setUsers, (error: unknown) => setMessage(errorText(error))); }, []);

  // The last match of a filter can disappear through an action, e.g. unlocking the only locked account.
  const active = users.some(filters[filter].match) ? filter : 0;
  const shown = users.filter((user) => filters[active].match(user) && plain(user.code).includes(plain(search)));

  async function run(task: () => Promise<string>) {
    setBusy(true);
    setMessage("");
    try { setMessage(await task()); } catch (error) { setMessage(errorText(error)); }
    finally { setBusy(false); }
  }

  const act = (user: User, action: Action) => {
    void run(async () => {
      await apiFetch("/api/v1/admin/users", { method: "POST", body: { userId: user.id, action, ...(actions[action].password ? { currentPassword: password } : {}) } });
      setOpen(null);
      setPassword("");
      return "Konto " + user.code + " wurde " + actions[action].done + "." + await refreshed(loadUsers().then(setUsers));
    });
  };

  const invite = (event: React.FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const { code, mailSent } = await apiFetch<{ code: string; mailSent: boolean }>("/api/v1/admin/invitations", { method: "POST", body: { email } });
      if (mailSent) setEmail("");
      return (mailSent ? "Einladung verschickt. Kontokennung: " + code + "." : "Die Einladung konnte nicht verschickt werden. Prüfe den E-Mail-Versand und lade die Adresse danach noch einmal ein.") + await refreshed(loadUsers().then(setUsers));
    });
  };

  return (
    <>
      {message && <p role="status" className="sticky top-2 z-10 mt-4 rounded-xl border border-[var(--line)] p-3 text-sm shadow-sm">{message}</p>}
      {!employer && <Section title="Person einladen">
        <Hint>Sie bekommt per E-Mail einen Link, der sieben Tage gilt, und legt Namen und Passwort selbst fest. Lädst du dieselbe Adresse noch einmal ein, ersetzt ein neuer Link den alten.</Hint>
        <form onSubmit={invite} className="mt-3">
          <div className="grid sm:max-w-sm">
            <Field label="E-Mail-Adresse" type="email" required maxLength={255} autoComplete="off" value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <button disabled={busy} className={"mt-4 " + primaryButton}>Einladung senden</button>
        </form>
      </Section>}
      <Section title={"Konten" + (users.length ? " (" + users.length + ")" : "")} id="users">
        <Hint>{employer ? "Diese Liste zeigt nur Kennungen. Welche Kennung zu wem gehört, steht unter „Mitarbeitende“. Weitere Administratoren, zum Beispiel aus der Personalabteilung, ernennst du hier." : "Du siehst bewusst keine Namen, E-Mail-Adressen oder Arbeitszeiten. Jede Person findet ihre Kennung in den eigenen Einstellungen."}</Hint>
        {users.length > 1 && <>
          <div className="mt-4 grid sm:max-w-sm"><Field label="Kennung suchen" type="search" placeholder="1A2B-3C4D" autoComplete="off" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
          <div role="group" aria-label="Konten filtern" className="mt-3 flex flex-wrap gap-2">
            {filters.map(({ label, match }, index) => {
              const count = users.filter(match).length;
              return count > 0 && <button key={label} type="button" aria-pressed={active === index} onClick={() => setFilter(index)} className={"border px-3 py-2 font-semibold " + (active === index ? "border-[var(--action)] bg-[var(--action)] text-white" : "border-[var(--line)]")}>{label} <span className="tabular-nums">{count}</span></button>;
            })}
          </div>
        </>}
        <ul className="mt-4 divide-y divide-[var(--line)]">
          {shown.map((user) => {
            const expanded = open?.id === user.id;
            const action = expanded ? open.action : undefined;
            const danger = action === "delete" || action === "lock";
            return (
              <li key={user.id} className="py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <strong className="text-base tabular-nums">{user.code}</strong>
                    <span className="ml-2 text-xs text-[var(--muted)]">seit {user.createdMonth.slice(5)}/{user.createdMonth.slice(0, 4)}</span>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {user.self && <Badge>Dein Konto</Badge>}
                      {user.role === "admin" && <Badge>Administrator</Badge>}
                      {user.locked && <Badge color="danger">Gesperrt</Badge>}
                      {user.invited ? <Badge color="warning">Eingeladen, noch nicht angemeldet</Badge> : <>
                        {!user.verified && <Badge color="warning">E-Mail nicht bestätigt</Badge>}
                        {user.secured ? <Badge color="good">Anmeldeschutz aktiv</Badge> : <Badge>Ohne Anmeldeschutz</Badge>}
                      </>}
                    </div>
                  </div>
                  {!user.self && <button type="button" disabled={busy} aria-expanded={expanded} aria-label={"Konto " + user.code + " verwalten"} onClick={() => { setOpen(expanded ? null : { id: user.id }); setPassword(""); }} className="shrink-0 border border-[var(--line)] px-3 py-2 font-semibold disabled:opacity-50">{expanded ? "Schließen" : "Verwalten"}</button>}
                </div>
                {expanded && !action && <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {(["sign_out", user.locked ? "unlock" : "lock", user.role === "admin" ? "make_user" : "make_admin", "delete"] as Action[]).map((key) => (
                    <button key={key} type="button" disabled={busy} onClick={() => actions[key].question ? setOpen({ id: user.id, action: key }) : act(user, key)} className="border border-[var(--line)] px-4 py-3 text-left hover:bg-slate-50 disabled:opacity-50">
                      <strong className={"block " + (key === "delete" ? "text-red-700" : "")}>{actions[key].label}</strong>
                      <span className="block text-xs text-[var(--muted)]">{actions[key].text}</span>
                    </button>
                  ))}
                </div>}
                {action && <form onSubmit={(event) => { event.preventDefault(); act(user, action); }} className="mt-3 rounded-xl border border-[var(--line)] bg-slate-50 p-4">
                  <h3 className="font-bold">{actions[action].label}: Konto {user.code}</h3>
                  <p className="mt-1 text-sm">{(employer && employerQuestions[action]) || actions[action].question}</p>
                  {actions[action].password && <div className="mt-3 grid sm:max-w-sm"><Field label="Dein aktuelles Passwort" type="password" required maxLength={128} autoComplete="current-password" autoFocus value={password} onChange={(event) => setPassword(event.target.value)} /></div>}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button disabled={busy} autoFocus={!actions[action].password} className={danger ? "bg-[var(--stop)] px-4 py-3 font-semibold text-white disabled:opacity-50" : primaryButton}>{actions[action].label}</button>
                    <button type="button" disabled={busy} onClick={() => { setOpen({ id: user.id }); setPassword(""); }} className={secondaryButton}>Abbrechen</button>
                  </div>
                </form>}
              </li>
            );
          })}
          {users.length > 0 && !shown.length && <li className="py-3 text-[var(--muted)]">Kein Konto mit dieser Kennung gefunden.</li>}
        </ul>
      </Section>
    </>
  );
}
