# Benachrichtigungen

Zeitlotse kann per Push-Nachricht, [ntfy](#ntfy) und E-Mail an Dinge erinnern, die sonst untergehen. Alles ist ausgeschaltet, bis du es unter **Einstellungen → Benachrichtigungen** einzeln einschaltest. E-Mails brauchen einen eingerichteten [E-Mail-Versand](installation.md#smtp-für-passwort-reset-registrierung-und-e-mail-mfa), Push-Nachrichten und ntfy nicht.

## Push-Nachrichten

Push-Nachrichten schaltest du auf jedem Gerät einzeln ein, höchstens zehn je Konto. **Testnachricht senden** prüft den ganzen Weg. Der Empfang endet mit der Anmeldung: beim Abmelden, wenn du das Gerät unter **Sicherheit** abmeldest, nach einem neuen Passwort oder einer Änderung am zweiten Faktor auf allen anderen Geräten und wenn ein Administrator dein Konto abmeldet oder sperrt. Läuft eine Anmeldung nur ab, kommen Erinnerungen weiter.

- **iPhone/iPad:** ab iOS 16.4 und nur in der App auf dem Home-Bildschirm. Zeitlotse in Safari öffnen → Teilen → **Zum Home-Bildschirm**, die App dort öffnen und Push einschalten.
- **Android und Desktop:** in aktuellen Browsern, auch ohne Installation.
- Der Server braucht HTTPS und ausgehenden Zugriff auf Port 443. Einzurichten ist sonst nichts.

Die Nachrichten laufen über den Push-Dienst des Browserherstellers (Apple, Google, Mozilla oder Microsoft). Ihr Inhalt ist für das Gerät verschlüsselt. Der Dienst sieht nur, wann der Server ein Gerät anspricht.

## ntfy

[ntfy](https://ntfy.sh) ist ein freier Benachrichtigungsdienst mit Apps für Android und iPhone. Du kannst je Konto ein Thema eintragen, zusätzlich zu Push und E-Mail:

1. In den Einstellungen unter **ntfy** Server und Thema prüfen, dein Passwort eingeben und **ntfy einrichten** wählen.
2. In der ntfy-App dasselbe Thema abonnieren, bei einem eigenen Server auch dessen Adresse angeben.
3. **Test an ntfy senden** prüft den Weg.

- **Thema:** Auf ntfy.sh kann jeder mitlesen, der das Thema kennt. Zeitlotse schlägt deshalb ein zufälliges vor.
- **Zugriffstoken:** nur nötig, wenn das Thema auf dem Server geschützt ist. Es wird verschlüsselt gespeichert und nie wieder angezeigt.
- **Eigener Server:** braucht eine öffentliche HTTPS-Adresse auf Port 443 ohne Unterpfad. Server im privaten Netz erreicht Zeitlotse absichtlich nicht, sonst könnte jedes Konto den Server interne Adressen ansprechen lassen.
- **Aussehen:** Jedes Ereignis hat ein eigenes Emoji, dazu kommen das Logo und ein Knopf **Zeitlotse öffnen**. Laufende Arbeitszeit meldet sich mit hoher Dringlichkeit, der Tagesabschluss ohne Ton. Was davon erscheint, hängt von der ntfy-App ab. Das Logo lädt das Handy direkt von deiner Installation, sie muss dafür von dort erreichbar sein.
- **Inhalt:** derselbe Text wie bei Push, dazu die Adresse deiner Zeitlotse-Installation zum Antippen. Anders als bei Push kann der Betreiber des ntfy-Servers beides lesen.
- ntfy hängt an keiner Anmeldung. Es bleibt beim Abmelden und nach einem neuen Passwort aktiv, bis du es mit **ntfy entfernen** abschaltest. Zum Ändern entfernst du es und richtest es neu ein.

## Ereignisse

| Ereignis | Wann | Datum im Schlüssel | Einstellbar |
|---|---|---|---|
| Fehlende Erfassung | Vergangener Tag mit Sollzeit ohne Arbeitszeit, Abwesenheit, Berufsschule, Bereitschaftsgutschrift oder Abschluss. Geprüft ab 8 Uhr am Folgetag, bis zu 7 Tage zurück und nur ab dem Tag des Einschaltens | der fehlende Tag | – |
| Laufende Arbeitszeit | Seit dem Einstempeln ist mindestens die eingestellte Zeit vergangen. Pausen zählen mit | Tag des Einstempelns | 1 bis 48 Stunden, Standard 10 |
| Gleitzeitkonto | Der gebuchte Saldo überschreitet den oberen oder unterschreitet den unteren Grenzwert. Der Grenzwert selbst löst nicht aus | Tag der Feststellung | je Richtung, leer für aus; Standard +20 und −10 Stunden |
| Feierabend | Während der Arbeit ist die Sollzeit für heute erreicht, Gutschriften eingerechnet. Nicht während einer Pause | der heutige Tag | – |
| Tagesabschluss | Der heutige oder gestrige Tag wurde von Hand abgeschlossen; der automatische Abschluss und ältere Tage lösen keine E-Mail aus | der abgeschlossene Tag | – |

- Alle Tage richten sich nach der Zeitzone des Kontos. Die laufende Zeit wird aus Zeitpunkten berechnet und stimmt deshalb auch über Mitternacht und bei der Zeitumstellung.
- Je Ereignis und Tag gibt es höchstens eine E-Mail, eine ntfy-Nachricht und eine Push-Nachricht je Gerät. Ein später hinzugefügtes Gerät meldet Vergangenes nicht nach. Wird ein Tag wieder geöffnet und erneut abgeschlossen, folgt keine zweite Bestätigung.
- Der Saldo meldet sich beim Verlassen des Bereichs, nicht täglich. Liegt er beim Einschalten schon außerhalb, kommt ein Hinweis. Ein zweiter Wechsel am selben Tag wird am nächsten Tag gemeldet, wenn er noch zutrifft.
- Vor dem Versand wird erneut geprüft: Ist das Ereignis abgeschaltet, das Konto gesperrt, der Tag nachgetragen oder ausgestempelt, entfällt die E-Mail.

Die Berechnung von Arbeitszeit und Saldo ist unverändert; die Prüfung liest nur `calculateDays` und das Gleitzeitjournal.

## Inhalt und Abmeldung

E-Mails, Push- und ntfy-Nachrichten nennen weder Datum, Dauer, Saldo noch Namen. Alle E-Mails von Zeitlotse nutzen dasselbe Layout aus `src/lib/mail-layout.ts`. Das Logo steckt als kleines PNG in der E-Mail selbst (`src/lib/mail-logo.ts`). Beim Öffnen wird nichts von einem Server geladen, Zählpixel gibt es nicht.

Jede E-Mail enthält einen Abmeldelink, der ohne Anmeldung funktioniert. Er ist mit einem aus `AUTH_SECRET` abgeleiteten HMAC signiert, gilt unbegrenzt und kann nur Benachrichtigungen dieses Kontos abschalten. Das Ereignis ist danach auch für Push und ntfy aus. Willst du nur keine E-Mails mehr, schalte in den Einstellungen **Auch per E-Mail** aus. Wird `AUTH_SECRET` geändert, werden alte Links ungültig.

- Das Token steht hinter `#`. Browser senden diesen Teil nicht mit, es landet daher in keinem Zugriffsprotokoll eines Servers oder Proxys.
- Erst der Knopf auf der Seite meldet ab. Mailscanner, die Links vorab öffnen, ändern nichts.
- Aus demselben Grund gibt es keinen `List-Unsubscribe`-Header: Er würde das Token im Adressteil verlangen, den Server protokollieren.

## Technik

1. Der Worker läuft im App-Prozess (`src/instrumentation.ts`, nur im Produktionsbetrieb) und prüft jede Minute alle Konten mit eingeschalteten Ereignissen. Davor schließt er einmal täglich je Konto die erfassten Tage ab. Der Abschluss von Hand legt seinen Eintrag in derselben Transaktion ab. Anfragen verschicken nie selbst eine E-Mail.
2. Einträge stehen in `notification_outbox`, eindeutig über Konto, Ereignis, lokales Datum und Empfänger (E-Mail oder Gerät). Adresse und Text werden erst beim Versand ermittelt und nicht gespeichert.
3. Der Versand holt jeden Eintrag einzeln mit `FOR UPDATE SKIP LOCKED` und reserviert ihn für 10 Minuten. Mehrere Prozesse stören sich deshalb nicht.
4. Nach einem Fehler folgen Versuche nach 5 Minuten, 15 Minuten, 1 Stunde und 4 Stunden. Nach dem fünften Fehlversuch ist der Status `failed`.
5. Einträge, die älter als 48 Stunden sind, entfallen (`cancelled`). Ohne Mailserver werden keine E-Mails geplant, Push-Nachrichten schon. Erledigte Einträge werden nach 90 Tagen gelöscht.
6. Push nutzt Web Push mit VAPID (`src/server/push.ts`, Paket `web-push`). Das Schlüsselpaar entsteht bei der ersten Nutzung und liegt verschlüsselt in `app_settings`. Die Geräteadresse kommt vom Browser und wird deshalb nur über `src/server/public-fetch.ts` angesprochen. Meldet der Dienst ein Gerät als abgemeldet (404 oder 410), wird es gelöscht.
7. ntfy (`src/server/ntfy.ts`) steht als eigene Zeile in `push_subscriptions` und durchläuft denselben Weg mit denselben Wiederholungen.

Wird `AUTH_SECRET` geändert, ist das Schlüsselpaar nicht mehr lesbar. Lösche dann `vapid_keys` aus `app_settings` und alle Zeilen aus `push_subscriptions`; danach schaltet jeder Push neu ein und richtet ntfy neu ein.

**Grenze:** SMTP kennt keine Transaktion mit der Datenbank. Stürzt der Server genau zwischen Versand und Vermerk ab, kann eine E-Mail doppelt ankommen. Beide tragen dieselbe `Message-ID`, viele Mailprogramme zeigen sie dann nur einmal.

## Fehlersuche

Im App-Log stehen nur Kennung, Versuch und Fehlercode, zum Beispiel `EAUTH 535` `PUSH 403` oder `NTFY 403`, nie Adressen oder Links. Stand der Warteschlange:

```bash
docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT event, subscription_id IS NOT NULL AS push, status, attempts, last_error, count(*) FROM notification_outbox GROUP BY 1, 2, 3, 4, 5"'
```

Fehlgeschlagene Einträge werden nicht von selbst erneut versucht. Den Versand testest du unter **Administration** mit **Testmail an mich senden**.
