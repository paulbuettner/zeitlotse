import { Suspense } from "react";
import { LoginScreen } from "@/components/login-screen";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata = { title: "Passwort zurücksetzen – Zeitlotse" };
export default function ResetPasswordPage() {
  return <LoginScreen><Suspense><ResetPasswordForm /></Suspense></LoginScreen>;
}
