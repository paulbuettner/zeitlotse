import Link from "next/link";

/** What everyone may want to set up on the own device, whoever manages the account. */
export function FirstSteps() {
  return (
    <>
      <li><Link href="/settings/notifications" className="text-[var(--brand)] underline">Erinnerungen per Push, E-Mail oder ntfy einschalten</Link></li>
      <li><Link href="/settings/install" className="text-[var(--brand)] underline">Zeitlotse als App auf den Startbildschirm legen</Link></li>
      <li><Link href="/help" className="text-[var(--brand)] underline">Die kurze Anleitung lesen</Link></li>
    </>
  );
}
