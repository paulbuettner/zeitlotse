import { LoginScreen } from "@/components/login-screen";
import { SetupForm } from "./setup-form";
export const metadata = { title: "Ersteinrichtung – Zeitlotse" };
export default function SetupPage() { return <LoginScreen><SetupForm /></LoginScreen>; }
