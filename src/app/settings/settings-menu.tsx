"use client";

import { useAccount } from "@/components/account";
import { formatCalendarDate } from "@/lib/format";
import { Menu, type MenuItem } from "./menu";
import { settingsPages } from "./pages";

export function SettingsMenu() {
  const { managedBy } = useAccount();
  const items = (group: keyof typeof settingsPages): MenuItem[] => settingsPages[group].filter((page) => !managedBy || !("own" in page))
    .map(({ slug, title, text, icon }) => ({ href: "/settings/" + slug, title, text, icon }));
  const account = items("account");
  if (!managedBy) account[account.length - 1].text = "Datenexport und Konto löschen";
  account.splice(1, 0, { href: "/security", title: "Sicherheit und Anmeldung", text: "Passkeys, zweiter Faktor, Passwort und Geräte", icon: "shield" });

  return (
    <Menu
      title="Einstellungen"
      intro={managedBy && <p className="mt-2 text-sm">{managedBy.name} verwaltet dieses Konto seit dem {formatCalendarDate(managedBy.since)}. Änderungen an Zeiten, Urlaub und Arbeitszeitmodell nimmt dein Arbeitgeber vor: <a href={"mailto:" + managedBy.contact} className="text-[var(--brand)] underline">{managedBy.contact}</a></p>}
      groups={[
        { title: "Arbeitszeit", items: items("work") },
        { title: "App", items: items("app") },
        { title: "Konto", items: account },
        { title: "Hilfe", items: [
          { href: "/help", title: "Anleitung", text: "Zeitlotse im Alltag, einfach erklärt", icon: "info" },
          ...(managedBy ? [] : [{ href: "/welcome", title: "Einrichtungsassistent", text: "Die wichtigsten Angaben Schritt für Schritt", icon: "settings" } as const]),
          { href: "/diagnostics", title: "Fehlerbericht", text: "Wenn etwas nicht funktioniert", icon: "report" },
        ] },
      ]}
    >
      <p className="mt-7 px-1 text-xs text-[var(--muted)]">Zeitlotse {process.env.APP_VERSION}{process.env.APP_COMMIT && " · Stand " + process.env.APP_COMMIT.slice(0, 7)}</p>
    </Menu>
  );
}
