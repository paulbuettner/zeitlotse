import type { IconName } from "@/components/icon";

/** `own`: not for people whose employer manages the account. */
type Page = { slug: string; title: string; text: string; icon: IconName; own?: boolean };

export const settingsPages = {
  work: [
    { slug: "schedules", title: "Arbeitszeitmodelle", text: "Deine Stunden je Wochentag", icon: "calendar" },
    { slug: "entries", title: "Zeitbuchungen", text: "Zeiten nachtragen, ansehen und löschen", icon: "clock" },
    { slug: "entry-kinds", title: "Vorlagen im Kalender", text: "Welche Abwesenheiten du eintragen kannst", icon: "list", own: true },
    { slug: "quick-stamp", title: "Schnell stempeln", text: "Mit QR-Code oder NFC-Aufkleber", icon: "qr" },
    { slug: "labour-hints", title: "Hinweise zum Arbeitszeitgesetz", text: "Pausen, lange Tage und Ruhezeit", icon: "info" },
  ],
  app: [
    { slug: "notifications", title: "Benachrichtigungen", text: "Push, ntfy und E-Mail", icon: "bell" },
    { slug: "display", title: "Darstellung", text: "Hell oder dunkel, Anzeige der Stunden", icon: "sun" },
    { slug: "install", title: "Zeitlotse als App", text: "Zum Startbildschirm hinzufügen", icon: "phone" },
  ],
  account: [
    { slug: "profile", title: "Profil", text: "Kontokennung, Zeitzone und Angaben für das PDF", icon: "user" },
    { slug: "privacy", title: "Datenschutz und Daten", text: "Datenexport und Zugriffe auf dein Konto", icon: "archive" },
  ],
} satisfies Record<string, Page[]>;

const all: Page[] = Object.values(settingsPages).flat();
export const findSettingsPage = (slug: string): Page | undefined => all.find((page) => page.slug === slug);
