import { LoginScreen } from "@/components/login-screen";
import { isPrivateInvitation } from "@/server/invitations";
import { InvitationForm } from "./invitation-form";

export const metadata = { title: "Passwort festlegen – Zeitlotse", robots: { index: false }, referrer: "no-referrer" as const };

export default async function InvitationPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  const value = typeof token === "string" ? token : "";
  return <LoginScreen><InvitationForm token={value} own={await isPrivateInvitation(value)} /></LoginScreen>;
}
