# ntfy einrichten

[ntfy](https://ntfy.sh) schickt Hinweise von Zeitlotse auf dein Handy oder deinen Computer. Der Dienst ist frei, und du brauchst dort kein Konto. Er eignet sich, wenn du die Hinweise in einer eigenen App sammeln willst oder Push-Nachrichten im Browser nicht funktionieren.

## In fünf Schritten

1. **App installieren:** „ntfy“ aus dem App Store, von Google Play oder F-Droid. Am Computer geht es auch im Browser unter [ntfy.sh/app](https://ntfy.sh/app).
2. **In Zeitlotse einrichten:** **Einstellungen → Benachrichtigungen → ntfy** öffnen. Server und Thema sind schon ausgefüllt. Dein Zeitlotse-Passwort eingeben und **ntfy einrichten** wählen.
3. **Thema abonnieren:** In der ntfy-App ein neues Abo hinzufügen und genau das angezeigte Thema eingeben, am besten mit **Thema kopieren**. Es sieht zum Beispiel so aus: `zeitlotse-k7Rw_x2Qm-9TzLbV4nYc8HfA`. Groß- und Kleinschreibung zählt.
4. **Testen:** In Zeitlotse **Test an ntfy senden** wählen.
5. **Hinweise auswählen:** Darunter mindestens ein Ereignis einschalten und speichern. Ohne eingeschaltetes Ereignis kommt nur die Testnachricht.

## Das Thema

Auf ntfy.sh kann jeder mitlesen, der ein Thema kennt, und auch selbst etwas dorthin schicken. Das Thema ist also wie ein Passwort. Zeitlotse erzeugt deshalb für jeden Nutzer einen eigenen Zufallscode aus 24 Buchstaben, Ziffern, `-` und `_`. Er lässt sich praktisch nicht erraten, und dass zwei Nutzer denselben bekommen, ist praktisch ausgeschlossen.

- **Anderes Thema vorschlagen** erzeugt vor dem Einrichten einen neuen Code. Du kannst auch ein eigenes Thema eintragen, erlaubt sind Buchstaben ohne Umlaute, Ziffern, `_` und `-`.
- **Neues Thema erzeugen** ersetzt ein eingerichtetes Thema, zum Beispiel wenn es jemand anderes kennt. Server und Zugriffstoken bleiben. Das alte Thema bekommt nichts mehr; abonniere das neue in der App.

## Was ankommt

| Hinweis | Emoji | Dringlichkeit |
|---|---|---|
| Fehlende Erfassung | 📅 | normal |
| Laufende Arbeitszeit | ⏰ | hoch |
| Gleitzeitkonto | ⚖️ | normal |
| Feierabend | 🎉 | normal |
| Tagesabschluss | ✅ | leise, ohne Ton |

Dazu kommen das Logo und ein Knopf **Zeitlotse öffnen**, wenn deine Installation unter einer `https`-Adresse läuft. Was davon erscheint, hängt von der ntfy-App ab. Das Logo lädt das Handy direkt von deiner Installation, sie muss dafür von dort erreichbar sein.

Die Texte nennen weder Zeiten, Tage noch Salden. Anders als bei Push kann der Betreiber des ntfy-Servers sie lesen, ebenso die Adresse deiner Installation. [Wann welcher Hinweis kommt](notifications.md#ereignisse)

## Eigener ntfy-Server

- Er braucht eine öffentliche HTTPS-Adresse auf Port 443 ohne Unterpfad, zum Beispiel `https://ntfy.example.com`. Einen Server im privaten Netz spricht Zeitlotse absichtlich nicht an, sonst könnte jedes Konto den Zeitlotse-Server interne Adressen abfragen lassen.
- In der ntfy-App gibst du beim Abo auch die Adresse deines Servers an.
- Damit Nachrichten auf dem iPhone sofort ankommen, muss auf dem ntfy-Server `upstream-base-url: "https://ntfy.sh"` gesetzt sein ([ntfy-Dokumentation](https://docs.ntfy.sh/config/#ios-instant-notifications)).

Ist der Zugriff auf Themen beschränkt, braucht Zeitlotse ein Zugriffstoken. Schreibrechte genügen. Auf dem ntfy-Server:

```bash
ntfy user add zeitlotse
ntfy access zeitlotse "zeitlotse-*" write-only
ntfy token add zeitlotse
```

Das angezeigte Token (`tk_…`) trägst du beim Einrichten in Zeitlotse ein. Es wird verschlüsselt gespeichert und nie wieder angezeigt. Dein Handy braucht für dieselben Themen ein eigenes ntfy-Konto mit Leserecht.

## Ändern und abschalten

- Für einen anderen Server oder ein anderes Token wählst du **ntfy entfernen** und richtest es neu ein.
- ntfy hängt an keiner Anmeldung. Es bleibt beim Abmelden und nach einem neuen Passwort aktiv, bis du es entfernst. Deshalb verlangt das Einrichten dein Passwort.

## Wenn nichts ankommt

- **„Der ntfy-Server erlaubt das Senden an dieses Thema nicht“:** Das Token fehlt, ist abgelaufen oder hat keine Schreibrechte.
- **„Die Adresse führt in ein privates Netz“:** siehe [Eigener ntfy-Server](#eigener-ntfy-server).
- **„Der ntfy-Server ist nicht erreichbar“:** Adresse prüfen und ob der Zeitlotse-Server ausgehend auf Port 443 zugreifen darf.
- **Test gesendet, aber nichts auf dem Handy:** Thema und Server in der App Zeichen für Zeichen vergleichen und die Mitteilungen für ntfy im Handy erlauben.
- **Nachrichten kommen auf Android verspätet:** in der ntfy-App für das Abo die sofortige Zustellung („Instant delivery“) einschalten.
- **Der Test kommt an, echte Hinweise nicht:** prüfen, ob das Ereignis eingeschaltet und gespeichert ist.
