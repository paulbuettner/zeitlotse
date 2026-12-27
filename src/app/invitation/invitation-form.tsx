"use client";

import { useState } from "react";
import Link from "next/link";
import { inputClass, primaryButton } from "@/app/settings/ui";
import { ErrorBox } from "@/components/assistant";
import { BrandLogo } from "@/components/brand";
import { apiFetch, errorText } from "@/lib/api-client";

export function InvitationForm({ token, own }: { token: string; own: boolean }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(token ? "" : "Der Link ist unvollständig. Öffne ihn bitte direkt aus der E-Mail.");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try { await apiFetch("/api/invitation", { method: "POST", body: { token, password, ...(own ? { name } : {}) } }); setDone(true); }
    catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  }

  return (
    <section className="zeit-login-card w-full max-w-md rounded-2xl border border-[var(--line)] bg-white p-6 sm:p-8">
      <div className="mb-7"><BrandLogo variant="full" /></div>
      <h1 className="text-2xl font-extrabold tracking-tight">{done ? (own ? "Konto eingerichtet" : "Passwort gespeichert") : own ? "Konto einrichten" : "Passwort festlegen"}</h1>
      {done ? <p className="mt-3 leading-7">Du kannst dich jetzt mit deiner E-Mail-Adresse anmelden.</p> : token && (
        <form onSubmit={submit} className="mt-4 space-y-4">
          {own && <label className="block text-sm font-medium">Name<input required minLength={2} maxLength={100} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} className={inputClass} /></label>}
          <label className="block text-sm font-medium">Passwort (mindestens 12 Zeichen)<input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className={inputClass} /></label>
          <p className="text-xs text-[var(--muted)]">Nur du kennst dieses Passwort. <Link href="/privacy" className="underline">Datenschutzhinweise</Link></p>
          <button disabled={busy} className={"w-full " + primaryButton}>{busy ? "Wird gespeichert …" : own ? "Konto einrichten" : "Passwort speichern"}</button>
        </form>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      <p className="mt-5"><Link href="/login" className="font-semibold text-[var(--brand)] underline">Zur Anmeldung</Link></p>
    </section>
  );
}
