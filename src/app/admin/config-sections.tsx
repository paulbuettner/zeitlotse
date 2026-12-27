import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { federalStates } from "@/app/calendar/holiday-import";
import { Field, Hint, inputClass, primaryButton, secondaryButton, Section, Select } from "@/app/settings/ui";
import { apiFetch, errorText } from "@/lib/api-client";
import { formatPlainHours, parseHours, type TimeFormat } from "@/lib/format";
import { missingPrivacyDetails, privacyFields } from "@/lib/privacy-details";
import type { AdminSettings } from "@/server/admin-settings";

const link = "text-[var(--brand)] underline";

/** Password, button and answer below the fields of a page. Only the values of this page are sent. */
function ConfigForm({ values, onSaved, testMail, children }: { values: () => object; onSaved?: () => void; testMail?: boolean; children: React.ReactNode }) {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function run(task: () => Promise<string>) {
    setBusy(true);
    setMessage("");
    try { setMessage(await task()); } catch (error) { setMessage(errorText(error)); } finally { setBusy(false); }
  }
  const save = () => run(async () => {
    const result = await apiFetch<{ message: string }>("/api/v1/admin/config", { method: "PATCH", body: { ...values(), currentPassword } });
    onSaved?.();
    if (!testMail) setCurrentPassword("");
    // The overview and pages visited before would otherwise still show the old values.
    router.refresh();
    return result.message;
  });
  const test = () => run(async () => {
    const { email } = await apiFetch<{ email: string }>("/api/v1/admin/test-mail", { method: "POST", body: { currentPassword } });
    return "Testmail an " + email + " verschickt. Schau auch im Spam-Ordner nach.";
  });
  return (
    <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
      {children}
      <Section title="Speichern">
        <div className="mt-3 grid sm:max-w-sm"><Field label="Dein aktuelles Passwort zur Bestätigung" type="password" required autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button disabled={busy || !currentPassword} className={primaryButton}>{busy ? "Bitte warten …" : "Speichern"}</button>
          {testMail && <button type="button" disabled={busy || !currentPassword} onClick={() => void test()} className={secondaryButton}>Testmail an mich senden</button>}
        </div>
        {testMail && <p className="mt-3 text-xs text-[var(--muted)]">Die Testmail nutzt die gespeicherten Zugangsdaten. Speichere Änderungen vorher.</p>}
        {message && <p role="status" className="mt-4 rounded-xl border border-[var(--line)] p-3 text-sm">{message}</p>}
      </Section>
    </form>
  );
}

export function MailSection({ initial }: { initial: AdminSettings }) {
  const [form, setForm] = useState({ smtpHost: initial.smtpHost, smtpPort: initial.smtpPort, smtpUser: initial.smtpUser, smtpFrom: initial.smtpFrom, smtpSecure: initial.smtpSecure });
  const [smtpPassword, setSmtpPassword] = useState("");
  const stored = initial.smtpPasswordConfigured;
  return (
    <ConfigForm testMail values={() => ({ ...form, ...(smtpPassword ? { smtpPassword } : {}) })} onSaved={() => setSmtpPassword("")}>
      <Section title="E-Mail-Versand">
        <Hint>Zeitlotse verschickt darüber Bestätigungen, neue Passwörter, Einmalcodes, Erinnerungen und Nachrichten.</Hint>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Mailserver (SMTP-Host)" value={form.smtpHost} onChange={(event) => setForm({ ...form, smtpHost: event.target.value })} />
          <Field label="Port" type="number" min={1} max={65535} value={form.smtpPort} onChange={(event) => setForm({ ...form, smtpPort: Number(event.target.value) })} />
          <Field label="Benutzername" autoComplete="off" value={form.smtpUser} onChange={(event) => setForm({ ...form, smtpUser: event.target.value })} />
          <Field label="Absender" value={form.smtpFrom} onChange={(event) => setForm({ ...form, smtpFrom: event.target.value })} />
          <label className="text-sm sm:col-span-2">Passwort für den Mailserver
            <input type="password" autoComplete="new-password" value={smtpPassword} onChange={(event) => setSmtpPassword(event.target.value)} placeholder={stored ? "Gespeichert – leer lassen, um es beizubehalten" : ""} className={inputClass} />
            <span className="mt-1 block text-xs text-[var(--muted)]">{stored ? "Ein Passwort ist hinterlegt. Es wird aus Sicherheitsgründen nicht angezeigt." : "Noch kein Passwort gespeichert."}</span>
          </label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={form.smtpSecure} onChange={(event) => setForm({ ...form, smtpSecure: event.target.checked })} />Direktes TLS verwenden (üblich bei Port 465; bei STARTTLS/587 deaktiviert lassen)</label>
        </div>
      </Section>
    </ConfigForm>
  );
}

export function NewAccountsSection({ initial }: { initial: AdminSettings }) {
  const employer = initial.operationMode === "employer";
  const [form, setForm] = useState({
    allowRegistration: initial.allowRegistration, defaultTimezone: initial.defaultTimezone, defaultEmployer: initial.defaultEmployer,
    defaultFederalState: initial.defaultFederalState, defaultTimeFormat: initial.defaultTimeFormat,
  });
  const [week, setWeek] = useState(() => formatPlainHours(initial.defaultWeekMinutes));
  return (
    <ConfigForm values={() => {
      const defaultWeekMinutes = parseHours(week, 5 * 1440);
      if (!defaultWeekMinutes || defaultWeekMinutes < 60) throw new Error("Bitte gib die Wochenstunden zum Beispiel als 39 oder 38,5 ein.");
      return { ...form, defaultWeekMinutes };
    }}>
      <Section title="Registrierung">
        {employer ? <p className="mt-3 text-sm">Im Arbeitgebermodus ist die Registrierung geschlossen. Konten legst du unter <Link href="/employer" className={link}>Mitarbeitende</Link> an.</p> : <label className="mt-3 flex items-start gap-3 text-sm">
          <input type="checkbox" checked={form.allowRegistration} onChange={(event) => setForm({ ...form, allowRegistration: event.target.checked })} className="mt-1" />
          <span><strong>Neue Benutzerkonten zulassen</strong><span className="mt-1 block text-[var(--muted)]">Ist diese Option deaktiviert, können keine weiteren Benutzer registriert werden. Bestehende Konten können sich weiterhin anmelden.</span></span>
        </label>}
      </Section>
      <Section title="Vorgaben für neue Konten">
        <Hint>Neue Konten starten mit diesen Werten. Bestehende Konten bleiben unverändert{employer ? "." : ", jede Person kann die Werte für sich ändern."}</Hint>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Stunden pro Woche (Montag bis Freitag)" value={week} onChange={(event) => setWeek(event.target.value)} />
          <Select label="Bundesland für Feiertage" value={form.defaultFederalState} onChange={(event) => setForm({ ...form, defaultFederalState: event.target.value })} options={[["", "Keine Vorgabe"], ...federalStates]} />
          <Field label="Arbeitgeber (optional, steht im PDF)" maxLength={120} value={form.defaultEmployer} onChange={(event) => setForm({ ...form, defaultEmployer: event.target.value })} />
          <Select label="Dauern anzeigen als" value={form.defaultTimeFormat} onChange={(event) => setForm({ ...form, defaultTimeFormat: event.target.value as TimeFormat })} options={[["clock", "Stunden und Minuten (7:30)"], ["decimal", "Dezimalstunden (7,50)"]]} />
          <Field label="Zeitzone" required placeholder="Europe/Berlin" value={form.defaultTimezone} onChange={(event) => setForm({ ...form, defaultTimezone: event.target.value })} />
        </div>
      </Section>
    </ConfigForm>
  );
}

export function PrivacySection({ initial }: { initial: AdminSettings }) {
  const [privacy, setPrivacy] = useState(initial.privacy);
  const missing = missingPrivacyDetails(privacy);
  return (
    <ConfigForm values={() => ({ privacy })}>
      <Section title="Angaben für die Datenschutzseite">
        <Hint>Diese Angaben stehen öffentlich auf der Seite <Link href="/privacy" className={link}>Datenschutzhinweise</Link>, auch ohne Anmeldung. Ob sie für deinen Einsatz ausreichen, musst du rechtlich selbst prüfen.</Hint>
        {missing.length > 0 && <p className="mt-3 text-sm"><strong>Es fehlt noch:</strong> {missing.join(", ")}</p>}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {privacyFields.map((field) => {
            const props = {
              maxLength: field.max, value: privacy[field.key], className: inputClass,
              onChange: (event: { target: { value: string } }) => setPrivacy({ ...privacy, [field.key]: event.target.value }),
            };
            return (
              <label key={field.key} className={"text-sm" + ("lines" in field ? " sm:col-span-2" : "")}>{field.label}{"required" in field ? "" : " (optional)"}
                {"lines" in field ? <textarea rows={3} {...props} /> : <input type={field.key === "email" ? "email" : "text"} {...props} />}
                {"hint" in field && <span className="mt-1 block text-xs text-[var(--muted)]">{field.hint}</span>}
              </label>
            );
          })}
        </div>
      </Section>
    </ConfigForm>
  );
}

type Decor = Pick<AdminSettings, "seasonDecor" | "holidayDecor">;

/** Also used by the assistant for the installation. */
export function DecorFields({ value, onChange }: { value: Decor; onChange: (value: Decor) => void }) {
  return (
    <>
      {([
        ["seasonDecor", "Jahreszeiten", "Schnee im Winter, Blüten im Frühling, Sonne im Sommer, Laub im Herbst"],
        ["holidayDecor", "Feiertage und besondere Tage", "Weihnachten (1. bis 26. Dezember), Silvester und Neujahr, Valentinstag, Ostern, Halloween"],
      ] as const).map(([key, label, text]) => (
        <label key={key} className="mt-4 flex items-start gap-3 text-sm">
          <input type="checkbox" checked={value[key]} onChange={(event) => onChange({ ...value, [key]: event.target.checked })} className="mt-1" />
          <span><strong>{label}</strong><span className="mt-1 block text-[var(--muted)]">{text}</span></span>
        </label>
      ))}
    </>
  );
}

export function DecorSection({ initial }: { initial: AdminSettings }) {
  const [form, setForm] = useState({ seasonDecor: initial.seasonDecor, holidayDecor: initial.holidayDecor });
  return (
    <ConfigForm values={() => form}>
      <Section title="Dekoration">
        <Hint>Kleine Verzierungen auf der Übersicht und in der Kopfzeile, für alle Konten. Auf der Anmeldeseite sind sie größer. Bedienung und Texte bleiben frei. Wer am Gerät „Bewegung reduzieren“ eingestellt hat, sieht keine Animation.</Hint>
        <DecorFields value={form} onChange={setForm} />
      </Section>
    </ConfigForm>
  );
}

export function AddressSection({ settings }: { settings: AdminSettings }) {
  return (
    <Section title="Adresse und Passkeys">
      <dl className="mt-3 grid gap-3 text-sm">
        {[["Adresse von Zeitlotse", settings.betterAuthUrl], ["Domain für Passkeys", settings.webauthnRpId], ["Weitere erlaubte Adressen", settings.trustedOrigins || "keine"]].map(([name, value]) =>
          <div key={name}><dt className="text-[var(--muted)]">{name}</dt><dd className="break-all font-medium">{value}</dd></div>)}
      </dl>
      <p className="mt-4 text-xs text-[var(--muted)]">Diese drei Werte entscheiden, ob die Anmeldung funktioniert. Ändere sie auf dem Server in der <code>.env</code> (BETTER_AUTH_URL, WEBAUTHN_RP_ID, TRUSTED_ORIGINS) und führe danach <code>docker compose up -d</code> aus.</p>
    </Section>
  );
}
