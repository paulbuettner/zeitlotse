import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AccountShell } from "@/components/account-shell";
import { TimeFormatProvider } from "@/components/time-format";
import { auth } from "@/lib/auth";
import { getAccountTimezone, getTimeFormat } from "@/server/account";
import { findSettingsPage } from "../pages";
import { SettingsClient } from "../settings-client";

type Props = { params: Promise<{ page: string }> };

export async function generateMetadata({ params }: Props) {
  return { title: (findSettingsPage((await params).page)?.title ?? "Einstellungen") + " – Zeitlotse" };
}

export default async function SettingsTopicPage({ params }: Props) {
  const page = findSettingsPage((await params).page);
  if (!page) notFound();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const { id } = session.user;
  return <TimeFormatProvider value={await getTimeFormat(id)}><AccountShell userId={id}><SettingsClient key={page.slug} slug={page.slug} title={page.title} timezone={await getAccountTimezone(id)} /></AccountShell></TimeFormatProvider>;
}
