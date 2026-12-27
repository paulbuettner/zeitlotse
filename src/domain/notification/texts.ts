import { renderMail, type RenderedMail } from "../../lib/mail-layout";
import type { NotificationEvent } from "./rules";

/**
 * Mails and push messages cross other people's servers and lock screens. They therefore name no date, duration,
 * balance or person; the details are only in the app.
 */
const texts: Record<NotificationEvent, { name: string; subject: string; text: string }> = {
  missing_day: { name: "Fehlende Erfassung", subject: "Ein Arbeitstag ist noch leer", text: "Für einen vergangenen Arbeitstag ist noch nichts erfasst. Prüfe, ob eine Zeit oder eine Abwesenheit fehlt." },
  open_interval: { name: "Laufende Arbeitszeit", subject: "Deine Arbeitszeit läuft noch", text: "Du bist ungewöhnlich lange eingestempelt. Prüfe, ob du das Ausstempeln vergessen hast." },
  balance: { name: "Gleitzeitkonto", subject: "Hinweis zu deinem Gleitzeitkonto", text: "Dein Gleitzeitkonto hat einen von dir festgelegten Grenzwert überschritten oder unterschritten." },
  day_closed: { name: "Tagesabschluss", subject: "Arbeitstag abgeschlossen", text: "Ein Arbeitstag wurde in deinem Konto abgeschlossen. Warst weder du das noch dein Arbeitgeber, prüfe deine Anmeldungen unter „Sicherheit“." },
  target_reached: { name: "Feierabend", subject: "Dein Tagessoll ist erreicht", text: "Du hast deine Sollzeit für heute geschafft. Denk ans Ausstempeln, wenn du Feierabend machst." },
};

export const eventName = (event: NotificationEvent) => texts[event].name;

export const notificationPush = (event: NotificationEvent) => ({ title: texts[event].subject, body: texts[event].text });

/** How ntfy shows an event: an emoji by its short code, and 2 (silent) to 4 (urgent) with 3 as the usual priority. */
export type NtfyLook = { tags: string[]; priority: number };

export const ntfyLook: Record<NotificationEvent, NtfyLook> = {
  missing_day: { tags: ["calendar"], priority: 3 },
  open_interval: { tags: ["alarm_clock"], priority: 4 },
  balance: { tags: ["balance_scale"], priority: 3 },
  day_closed: { tags: ["white_check_mark"], priority: 2 },
  target_reached: { tags: ["tada"], priority: 3 },
};

/** Written by an administrator, so its text does leave the app. */
export const adminMessageLook: NtfyLook = { tags: ["loudspeaker"], priority: 3 };

export const adminMessageMail = ({ title, body }: { title: string; body: string }, appUrl: string): RenderedMail => renderMail({
  subject: title, title, text: body.split(/\n+/), action: { label: "Zeitlotse öffnen", url: appUrl },
  note: "Diese Nachricht hat die Administration deiner Zeitlotse-Installation verschickt.",
});

export const notificationMail = (event: NotificationEvent, appUrl: string, unsubscribeUrl: string): RenderedMail => {
  const { name, subject, text } = texts[event];
  return renderMail({
    subject, title: subject, text: [text], action: { label: "Zeitlotse öffnen", url: appUrl },
    note: "Du bekommst diese E-Mail, weil du „" + name + "“ in den Einstellungen eingeschaltet hast.",
    noteLink: { label: "Abbestellen", url: unsubscribeUrl },
  });
};
