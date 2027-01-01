"use client";

import { TopicPage } from "@/app/settings/menu";
import type { AdminSettings } from "@/server/admin-settings";
import { BackupSection } from "./backup-section";
import { AddressSection, DecorSection, MailSection, NewAccountsSection, PrivacySection } from "./config-sections";
import { MessageSection } from "./message-section";
import { ModeSection } from "./mode-section";
import { UpdateSection } from "./update-section";
import { UserSection } from "./user-section";

export function AdminClient({ slug, title, settings, timezone }: { slug: string; title: string; settings: AdminSettings; timezone: string }) {
  return (
    <TopicPage title={title} back={{ href: "/admin", label: "Administration" }}>
      {slug === "users" && <UserSection employer={settings.operationMode === "employer"} />}
      {slug === "messages" && <MessageSection timezone={timezone} />}
      {slug === "new-accounts" && <NewAccountsSection initial={settings} />}
      {slug === "mode" && <ModeSection mode={settings.operationMode} />}
      {slug === "mail" && <MailSection initial={settings} />}
      {slug === "privacy" && <PrivacySection initial={settings} />}
      {slug === "decor" && <DecorSection initial={settings} />}
      {slug === "address" && <AddressSection settings={settings} />}
      {slug === "updates" && <UpdateSection timezone={timezone} />}
      {slug === "backups" && <BackupSection timezone={timezone} />}
    </TopicPage>
  );
}
