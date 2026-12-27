import { LoginScreen } from "@/components/login-screen";
import { RegisterForm } from "./register-form";

export const metadata = { title: "Konto erstellen – Zeitlotse" };

export default function RegisterPage() {
  return <LoginScreen><RegisterForm /></LoginScreen>;
}
