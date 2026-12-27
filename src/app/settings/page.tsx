import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountShell } from "@/components/account-shell";
import { auth } from "@/lib/auth";
import { SettingsMenu } from "./settings-menu";

export const metadata = { title: "Einstellungen – Zeitlotse" };

export default async function SettingsPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return <AccountShell userId={session.user.id}><SettingsMenu /></AccountShell>;
}
