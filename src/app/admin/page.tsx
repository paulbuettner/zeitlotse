import { AccountShell } from "@/components/account-shell";
import { Menu, type MenuItem } from "@/app/settings/menu";
import { missingPrivacyDetails } from "@/lib/privacy-details";
import { requireAdmin } from "@/server/admin";
import { getAdminSettings } from "@/server/admin-settings";
import { getBackups } from "@/server/backups";
import { adminPages } from "./pages";

export const metadata = { title: "Administration – Zeitlotse" };

export default async function AdminPage() {
  const { userId } = await requireAdmin();
  const [settings, backups] = await Promise.all([getAdminSettings(), getBackups()]);
  const warnings: Record<string, string | false> = {
    mail: !(settings.smtpHost && settings.smtpPasswordConfigured) && "Noch nicht eingerichtet",
    privacy: missingPrivacyDetails(settings.privacy).length > 0 && "Es fehlen noch Angaben",
    backups: backups.overdue ? "Letztes Backup ist überfällig" : backups.job === "failed" && "Letzter Auftrag fehlgeschlagen",
  };
  const items = (group: keyof typeof adminPages): MenuItem[] => adminPages[group].map(({ slug, title, text, icon }) => ({ href: "/admin/" + slug, title, text, icon, warning: warnings[slug] || undefined }));
  return (
    <AccountShell userId={userId}>
      <Menu title="Administration" groups={[
        { title: "Nutzer", items: [...(settings.operationMode === "employer" ? [{ href: "/employer", title: "Mitarbeitende", text: "Zeiten, Urlaub und Konten verwalten", icon: "calendar" } as const] : []), ...items("people")] },
        { title: "Installation", items: items("installation") },
        { title: "Wartung", items: [...items("maintenance"), { href: "/admin/setup", title: "Einrichtungsassistent", text: "Die Installation Schritt für Schritt einrichten", icon: "list" }] },
      ]} />
    </AccountShell>
  );
}
