import { BrandLogo } from "@/components/brand";
import { LoginScreen } from "@/components/login-screen";

export const metadata = { title: "E-Mail-Adresse bestätigen – Zeitlotse", robots: { index: false } };

/** Target of the link in the confirmation mail. Better Auth adds "error" if the link is no longer valid. */
export default async function EmailConfirmedPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const failed = Boolean((await searchParams).error);
  return (
    <LoginScreen>
      <section className="zeit-login-card w-full max-w-md rounded-2xl border border-[var(--line)] bg-white p-6 sm:p-8">
        <div className="mb-7"><BrandLogo variant="full" /></div>
        <h1 className="text-2xl font-extrabold tracking-tight">{failed ? "Link nicht mehr gültig" : "E-Mail-Adresse bestätigt"}</h1>
        <p className="mt-3 leading-7">{failed
          ? "Der Bestätigungslink ist abgelaufen oder unvollständig. Melde dich mit deiner E-Mail-Adresse und deinem Passwort an, dann schicken wir dir einen neuen Link."
          : "Du kannst dich jetzt bei Zeitlotse anmelden und diese Seite schließen."}</p>
      </section>
    </LoginScreen>
  );
}
