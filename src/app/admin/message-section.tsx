import { useCallback, useEffect, useState } from "react";
import { Field, Hint, inputClass, listClass, primaryButton, Section } from "@/app/settings/ui";
import { apiFetch, errorText } from "@/lib/api-client";
import type { MessageChannel, SentMessage } from "@/server/admin-messages";

type Account = { id: string; code: string; role: "admin" | "user"; locked: boolean; verified: boolean; self: boolean };
type Data = { mailReady: boolean; messages: SentMessage[] };

const channelNames: Record<MessageChannel, string> = { push: "Push", email: "E-Mail", ntfy: "ntfy" };
const names = Object.entries(channelNames) as Array<[MessageChannel, string]>;
const toggle = <T,>(list: T[], item: T, on: boolean) => on ? [...list, item] : list.filter((other) => other !== item);
const emptyMessage = () => ({ id: crypto.randomUUID() as string, title: "", body: "" });
const choice = "flex min-h-11 items-center gap-2 text-sm";

export function MessageSection() {
  const [data, setData] = useState<Data | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [message, setMessage] = useState(emptyMessage);
  const [channels, setChannels] = useState<MessageChannel[]>(["push"]);
  const [everyone, setEveryone] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const waiting = data?.messages.some((sent) => sent.waiting > 0);

  const load = useCallback(() => apiFetch<Data>("/api/v1/admin/messages").then(setData), []);
  useEffect(() => { load().catch((error: unknown) => setStatus(errorText(error))); }, [load]);
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => { load().catch(() => undefined); }, 15_000);
    return () => window.clearInterval(timer);
  }, [waiting, load]);

  // Loaded when needed, so that accounts created in the meantime are included.
  function choose() {
    setEveryone(false);
    apiFetch<Account[]>("/api/v1/admin/users").then((all) => setAccounts(all.filter((account) => account.verified && !account.locked)), (error: unknown) => setStatus(errorText(error)));
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (everyone && !window.confirm("Diese Nachricht an alle Konten verschicken?")) return;
    setBusy(true);
    setStatus("");
    try {
      const { messages } = await apiFetch<Data>("/api/v1/admin/messages", { method: "POST", body: { ...message, channels, userIds: everyone ? null : selected, currentPassword: password } });
      setData((current) => current && { ...current, messages });
      const recipients = messages.find((sent) => sent.id === message.id)?.recipients;
      setStatus("Die Nachricht geht in der nächsten Minute an " + (recipients === 1 ? "1 Konto." : recipients + " Konten."));
      setMessage(emptyMessage());
      setPassword("");
    } catch (error) { setStatus(errorText(error)); } finally { setBusy(false); }
  }

  return (
    <Section title="Nachrichtencenter" id="messages">
      <Hint>Schicke eine Nachricht an Nutzer, zum Beispiel vor einer Wartung. Antworten sind nicht möglich.</Hint>
      <form onSubmit={send} className="mt-4 grid gap-4">
        <Field label="Betreff" required maxLength={100} value={message.title} onChange={(event) => setMessage({ ...message, title: event.target.value })} />
        <label className="block text-sm">Nachricht<textarea required maxLength={1000} rows={5} value={message.body} onChange={(event) => setMessage({ ...message, body: event.target.value })} className={inputClass} /></label>
        <fieldset>
          <legend className="text-sm font-semibold">Verschicken per</legend>
          <div className="flex flex-wrap gap-x-6">
            {names.map(([channel, name]) => <label key={channel} className={choice}>
              <input type="checkbox" disabled={channel === "email" && !data?.mailReady} checked={channels.includes(channel)} onChange={(event) => setChannels(toggle(channels, channel, event.target.checked))} />{name}
            </label>)}
          </div>
          <Hint>Push und ntfy erreichen nur, wer sie selbst eingerichtet hat. {data && !data.mailReady ? "Für E-Mails fehlt noch der Mailserver." : "E-Mails gehen an alle ausgewählten Konten."}</Hint>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-semibold">Empfänger</legend>
          <div className="flex flex-wrap gap-x-6">
            <label className={choice}><input type="radio" name="recipients" checked={everyone} onChange={() => setEveryone(true)} />Alle Konten</label>
            <label className={choice}><input type="radio" name="recipients" checked={!everyone} onChange={choose} />Einzelne Konten</label>
          </div>
          {!everyone && <div className="max-h-64 overflow-y-auto rounded-xl border border-[var(--line)] px-3 py-1">
            {accounts.map((account) => <label key={account.id} className={choice}>
              <input type="checkbox" checked={selected.includes(account.id)} onChange={(event) => setSelected(toggle(selected, account.id, event.target.checked))} />
              <span><span className="tabular-nums">{account.code}</span>{account.self && " (du)"}{account.role === "admin" && " · Administrator"}</span>
            </label>)}
          </div>}
        </fieldset>
        <div className="grid sm:max-w-sm"><Field label="Dein aktuelles Passwort zur Bestätigung" type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></div>
        <button disabled={busy || !password || !channels.length || !everyone && !selected.length} className={primaryButton + " justify-self-start"}>Nachricht verschicken</button>
      </form>
      {status && <p role="status" className="mt-4 rounded-xl border border-[var(--line)] p-3 text-sm">{status}</p>}
      {data && data.messages.length > 0 && <>
        <h3 className="mt-6 text-sm font-semibold">Zuletzt verschickt</h3>
        <ul className={listClass}>
          {data.messages.map((sent) => <li key={sent.id} className="py-3">
            <strong className="break-words">{sent.title}</strong>
            <span className="mt-1 block text-xs text-[var(--muted)]">
              {new Date(sent.createdAt).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })} Uhr · {sent.recipients === 1 ? "1 Konto" : sent.recipients + " Konten"} · {sent.channels.map((channel) => channelNames[channel]).join(", ")}
              <span className="block">{sent.sent} zugestellt{sent.waiting > 0 && ", " + sent.waiting + " unterwegs"}{sent.failed > 0 && <strong className="text-red-600">, {sent.failed} fehlgeschlagen</strong>}</span>
            </span>
          </li>)}
        </ul>
      </>}
    </Section>
  );
}
