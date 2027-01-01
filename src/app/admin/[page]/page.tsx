import { notFound } from "next/navigation";
import { AccountShell } from "@/components/account-shell";
import { getAccountTimezone } from "@/server/account";
import { requireAdmin } from "@/server/admin";
import { getAdminSettings } from "@/server/admin-settings";
import { AdminClient } from "../admin-client";
import { findAdminPage } from "../pages";

type Props = { params: Promise<{ page: string }> };

export async function generateMetadata({ params }: Props) {
  return { title: (findAdminPage((await params).page)?.title ?? "Administration") + " – Zeitlotse" };
}

export default async function AdminTopicPage({ params }: Props) {
  const page = findAdminPage((await params).page);
  if (!page) notFound();
  const { userId } = await requireAdmin();
  const [settings, timezone] = await Promise.all([getAdminSettings(), getAccountTimezone(userId)]);
  return <AccountShell userId={userId}><AdminClient key={page.slug + settings.operationMode} slug={page.slug} title={page.title} settings={settings} timezone={timezone} /></AccountShell>;
}
