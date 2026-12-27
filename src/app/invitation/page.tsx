import { LoginScreen } from "@/components/login-screen";
import { InvitationForm } from "./invitation-form";

export const metadata = { title: "Passwort festlegen – Zeitlotse", robots: { index: false }, referrer: "no-referrer" as const };

export default async function InvitationPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return <LoginScreen><InvitationForm token={typeof token === "string" ? token : ""} /></LoginScreen>;
}
