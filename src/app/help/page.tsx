import { headers } from "next/headers";
import Link from "next/link";
import { AccountShell } from "@/components/account-shell";
import { auth } from "@/lib/auth";
import { getEmployerStatus, getOperationMode } from "@/server/employer";

export const metadata = { title: "Anleitung – Zeitlotse" };

type Children = { children: React.ReactNode };
const Topic = ({ title, open, children }: Children & { title: string; open?: boolean }) => (
  <details open={open} className="mt-3 border">
    <summary className="cursor-pointer text-lg font-bold">{title}</summary>
    <div className="mt-3 space-y-3 text-sm leading-6">{children}</div>
  </details>
);
const Steps = ({ children }: Children) => <ol className="list-decimal space-y-2 pl-5">{children}</ol>;
const Points = ({ children }: Children) => <ul className="list-disc space-y-2 pl-5">{children}</ul>;
const To = ({ href, children }: Children & { href: string }) => <Link href={href} className="text-[var(--brand)] underline">{children}</Link>;

/** `managed`: the employer enters everything except the clocking. */
function Guide({ managed }: { managed: boolean }) {
  return <>
    <p className="mt-2 text-sm">So nutzt du Zeitlotse im Alltag. Tippe auf ein Thema, um es zu öffnen.</p>

    <Topic title="Erste Schritte" open>
      <Steps>
        <li>Öffne den Link aus deiner Einladung und lege ein Passwort mit mindestens 12 Zeichen fest. Der Link gilt sieben Tage.{!managed && " Ohne Einladung tippst du auf der Anmeldeseite auf „Registrieren“, falls der Betreiber das erlaubt, und bestätigst danach deine E-Mail-Adresse."}</li>
        <li>Melde dich mit E-Mail-Adresse und Passwort an.</li>
        <li>{managed ? "Lies, wer deine Zeiten sehen kann, und bestätige es. Arbeitszeit und Urlaub hinterlegt dein Arbeitgeber." : "Ein Assistent fragt dich nach Arbeitszeit, Feiertagen und Urlaub. Du kannst ihn überspringen und später in den Einstellungen nachholen."}</li>
        <li>Lege Zeitlotse auf deinen Startbildschirm und schalte <To href="/settings/notifications">Erinnerungen</To> ein, wenn du möchtest.</li>
      </Steps>
    </Topic>

    <Topic title="Zeitlotse als App aufs Handy">
      <Points>
        <li><strong>iPhone und iPad:</strong> Öffne Zeitlotse in Safari, tippe auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Siehst du „Teilen“ nicht, tippe zuerst auf die drei Punkte neben der Adresse.</li>
        <li><strong>Android und Computer:</strong> Tippe unter <To href="/settings/install">Zeitlotse als App</To> auf „Zum Startbildschirm hinzufügen“.</li>
      </Points>
    </Topic>

    <Topic title="Kommen, Pause und Gehen">
      <Steps>
        <li>Tippe zu Arbeitsbeginn auf der <To href="/">Übersicht</To> auf „Kommen“.</li>
        <li>Machst du Pause, tippe auf „Pause starten“ und danach auf „Pause beenden“.</li>
        <li>Tippe zum Feierabend auf „Gehen“. Eine laufende Pause beendest du vorher.</li>
      </Steps>
      <p>Während der Arbeit siehst du dort auch, wann du deine Stunden für heute voraussichtlich geschafft hast.</p>
      <p>Noch schneller geht es mit einem QR-Code oder NFC-Aufkleber, siehe <To href="/settings/quick-stamp">Schnell stempeln</To>.</p>
    </Topic>

    <Topic title="Stempeln ohne Internet">
      <p>Du kannst auf der geöffneten Übersicht auch ohne Verbindung stempeln. Zeitlotse merkt sich die Uhrzeit auf deinem Gerät und überträgt sie, sobald du wieder online bist. Öffne die App dafür innerhalb von sieben Tagen noch einmal.</p>
      <p>Lässt sich etwas nicht übertragen, steht es auf der Übersicht unter „Nicht übernommene Buchungen“. {managed ? "Gib die Zeit dann deinem Arbeitgeber weiter" : "Trage die Zeit dann nach"} und tippe auf „Verwerfen“. Kalender, Auswertungen und Einstellungen brauchen Internet.</p>
    </Topic>

    <Topic title="Stempeln vergessen oder falsch gestempelt">
      {managed ? <p>Zeiten nachtragen und ändern kann nur dein Arbeitgeber. Schreib ihm, was fehlt oder nicht stimmt. Die Adresse steht oben in den <To href="/settings">Einstellungen</To>, deine Buchungen findest du unter <To href="/settings/entries">Zeitbuchungen</To>.</p> : <>
        <Steps>
          <li>Öffne <To href="/settings/entries">Einstellungen → Zeitbuchungen</To>.</li>
          <li>Ist eine Buchung falsch, lösche sie dort in der Liste.</li>
          <li>Trage Beginn und Ende mit einer kurzen Begründung ein und speichere. Pausen trägst du danach einzeln ein.</li>
        </Steps>
        <p>Hast du „Gehen“ vergessen, tippe zuerst auf „Gehen“ und ersetze die Buchung dann auf diesem Weg.</p>
      </>}
    </Topic>

    <Topic title="Urlaub, Krankheit und freie Tage">
      {managed ? <p>Urlaub, Krankheit und andere Abwesenheiten trägt dein Arbeitgeber ein. Im <To href="/calendar">Kalender</To> siehst du sie und deinen Resturlaub. Einen Antrag kannst du in Zeitlotse nicht stellen, melde dich dafür wie gewohnt bei deinem Arbeitgeber.</p> : <>
        <Steps>
          <li>Tippe im <To href="/calendar">Kalender</To> auf den ersten Tag und bei mehreren Tagen danach auf den letzten.</li>
          <li>Wähle aus, was du eintragen möchtest, zum Beispiel Urlaub oder Krankheit.</li>
          <li>Tippe unten auf den Knopf zum Eintragen.</li>
        </Steps>
        <Points>
          <li>Bei <strong>Urlaub, Krankheit und Feiertagen</strong> entstehen keine Minusstunden.</li>
          <li>Ein <strong>Gleittag</strong> wird mit deinen Überstunden verrechnet.</li>
          <li>Unter <strong>Dein Urlaub</strong> trägst du deine Urlaubstage im Jahr ein und siehst, wie viele übrig sind.</li>
        </Points>
      </>}
    </Topic>

    <Topic title="Das Gleitzeitkonto verstehen">
      <p>Das Gleitzeitkonto zeigt deine Plus- oder Minusstunden. Für jeden Tag zählt: gearbeitete Zeit ohne Pausen, minus die Stunden, die du laut Arbeitszeitmodell arbeiten sollst.</p>
      <Points>
        <li>Ein Tag kommt erst aufs Konto, wenn er abgeschlossen ist. Das passiert von selbst am nächsten Morgen ab 8 Uhr.</li>
        <li>Ein Arbeitstag ohne jede Zeit bleibt offen und heißt „Ohne Buchung“. {managed ? "Sag deinem Arbeitgeber Bescheid, was an dem Tag war." : "Trage nach, was an dem Tag war, oder schließe ihn in den Auswertungen ab. Dann zählt er als Minusstunden."}</li>
        {!managed && <li>Deine Stunden je Wochentag änderst du unter <To href="/settings/schedules">Arbeitszeitmodelle</To>. Lege dafür ein neues Modell an, damit frühere Tage richtig bleiben.</li>}
      </Points>
    </Topic>

    <Topic title="Auswertungen und PDF">
      <p>Unter <To href="/reports">Auswertungen</To> wählst du einen Zeitraum und siehst jeden Tag einzeln. Mit „PDF zum Ausdrucken“ lädst du einen Arbeitszeitnachweis herunter, mit „CSV exportieren“ eine Tabelle. Die <To href="/reports/year">Jahresübersicht</To> zeigt alle Monate.</p>
      <p>Zu jedem Tag kannst du eine kurze Notiz schreiben, zum Beispiel „Homeoffice“. {managed ? "Dein Arbeitgeber sieht sie in Zeitlotse nicht. Sie steht aber in deinem eigenen PDF." : "Sie steht auch im PDF."}</p>
    </Topic>

    <Topic title="Erinnerungen">
      <p>Unter <To href="/settings/notifications">Benachrichtigungen</To> wählst du, woran Zeitlotse dich erinnert: zum Beispiel an vergessenes Ausstempeln, einen leeren Arbeitstag oder deinen Feierabend. Die Hinweise kommen als Push auf dein Gerät, per E-Mail oder über die App ntfy.</p>
      <p>Auf dem iPhone geht Push nur, wenn du Zeitlotse vom Home-Bildschirm aus öffnest.</p>
    </Topic>

    <Topic title="Passwort und sichere Anmeldung">
      <Points>
        <li><strong>Passwort vergessen:</strong> Tippe auf der Anmeldeseite auf „Passwort vergessen?“. Du bekommst einen Link per E-Mail.</li>
        <li><strong>Ohne Passwort anmelden:</strong> Richte unter <To href="/security">Sicherheit</To> einen Passkey ein. Dann genügt zum Beispiel Face ID oder dein Fingerabdruck.</li>
        <li><strong>Zweiter Faktor:</strong> Dort schaltest du auch einen Code per App oder E-Mail dazu. Bewahre die angezeigten Recovery-Codes gut auf. Mit ihnen kommst du ins Konto, wenn dein Handy weg ist.</li>
        <li><strong>Gerät verloren:</strong> Melde es unter „Angemeldete Geräte“ ab und ändere dein Passwort.</li>
      </Points>
    </Topic>

    <Topic title="Wer sieht meine Daten?">
      {managed
        ? <p>Die Administratoren deines Arbeitgebers sehen deine Zeiten ab dem Tag, an dem dein Konto zugeordnet wurde. Deine Notizen sehen sie nicht. Jeder Zugriff wird festgehalten, du findest ihn unter <To href="/settings/privacy">Datenschutz und Daten</To>.</p>
        : <p>In der App siehst nur du deine Zeiten, auch Administratoren sehen sie dort nicht. Wer den Server betreibt, kann technisch auf gespeicherte Daten zugreifen. Unter <To href="/settings/privacy">Datenschutz und Daten</To> lädst du deine Daten herunter oder löschst dein Konto.</p>}
      <p>Mehr dazu steht in den <To href="/privacy">Datenschutzhinweisen</To>.</p>
    </Topic>

    <Topic title="Wenn etwas nicht klappt">
      <Points>
        <li><strong>Keine E-Mail bekommen:</strong> Sieh im Spam-Ordner nach. Ist ein Einladungslink abgelaufen, bitte um einen neuen.</li>
        <li><strong>Etwas lädt nicht oder zeigt alte Werte:</strong> Prüfe deine Verbindung und öffne Zeitlotse neu.</li>
        <li><strong>Der Saldo wirkt falsch:</strong> Suche in den Auswertungen nach Tagen ohne Buchung, fehlenden Pausen und fehlendem Urlaub.</li>
        <li><strong>Der Fehler bleibt:</strong> Lade den <To href="/diagnostics">Fehlerbericht</To> herunter und schicke ihn der Person, die Zeitlotse bei euch betreut.</li>
      </Points>
    </Topic>
  </>;
}

/** Also readable without a session, so that administrators can pass on the address before the first sign-in. */
export default async function HelpPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  const managed = session ? (await getEmployerStatus(session.user.id)).managed : await getOperationMode() === "employer";
  const page = (
    <main className="zeit-settings-page mx-auto max-w-3xl">
      {session ? <Link href="/settings">← Einstellungen</Link> : <Link href="/login">← Zur Anmeldung</Link>}
      <h1 className="text-3xl font-bold">Anleitung</h1>
      <Guide managed={managed} />
    </main>
  );
  return session ? <AccountShell userId={session.user.id}>{page}</AccountShell> : page;
}
