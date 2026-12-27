import Link from "next/link";
import { Hint, Section } from "../ui";

export function ExportSection() {
  return (
    <Section title="Datenexport">
      <Hint>Lade eine Kopie deiner persönlichen Zeitlotse-Daten herunter. Der Export enthält ausschließlich Datensätze deines angemeldeten Kontos.</Hint>
      <a href="/api/v1/privacy/export" className="mt-4 inline-flex rounded-xl border border-[var(--line)] px-4 py-3 text-sm font-semibold hover:bg-slate-50">Meine Daten exportieren (JSON)</a>
      <p className="mt-3 text-xs text-[var(--muted)]">Der Export ist nicht verschlüsselt, bewahre ihn sicher auf. <Link href="/privacy#security" className="text-[var(--brand)] underline">So schützt Zeitlotse deine Daten</Link></p>
    </Section>
  );
}
