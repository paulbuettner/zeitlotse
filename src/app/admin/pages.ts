import type { IconName } from "@/components/icon";

type Page = { slug: string; title: string; text: string; icon: IconName };

export const adminPages = {
  people: [
    { slug: "users", title: "Nutzerverwaltung", text: "Personen einladen, Konten sperren, Adminrechte vergeben", icon: "users" },
    { slug: "messages", title: "Nachrichtencenter", text: "Nutzern eine Nachricht schicken", icon: "message" },
    { slug: "new-accounts", title: "Neue Konten", text: "Registrierung und Vorgaben zum Start", icon: "user" },
  ],
  installation: [
    { slug: "mode", title: "Nutzung", text: "Einzelnutzung oder Arbeitgeber", icon: "settings" },
    { slug: "mail", title: "E-Mail-Versand", text: "Mailserver und Testmail", icon: "mail" },
    { slug: "privacy", title: "Angaben für die Datenschutzseite", text: "Betreiber, Kontakt und Rechtsgrundlage", icon: "shield" },
    { slug: "decor", title: "Dekoration", text: "Jahreszeiten und Feiertage", icon: "sun" },
    { slug: "address", title: "Adresse und Passkeys", text: "Unter welcher Adresse Zeitlotse läuft", icon: "globe" },
  ],
  maintenance: [
    { slug: "updates", title: "Version und Updates", text: "Neue Versionen prüfen und installieren", icon: "refresh" },
    { slug: "backups", title: "Backups", text: "Datenbank-Backups ansehen, erstellen und löschen", icon: "archive" },
  ],
} satisfies Record<string, Page[]>;

const all: Page[] = Object.values(adminPages).flat();
export const findAdminPage = (slug: string): Page | undefined => all.find((page) => page.slug === slug);
