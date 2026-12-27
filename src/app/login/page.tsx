import { Suspense } from "react";
import { LoginScreen } from "@/components/login-screen";
import { getAdminSettings } from "@/server/admin-settings";
import { LoginForm } from "./login-form";

export const metadata = { title: "Anmelden – Zeitlotse" };

// Administrators open and close the registration at any time.
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  // Without the database nobody can sign in either; the page then stays as it is.
  const registration = await getAdminSettings().then((settings) => settings.allowRegistration, () => true);
  return <LoginScreen><Suspense><LoginForm registration={registration} /></Suspense></LoginScreen>;
}
