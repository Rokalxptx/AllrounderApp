# Hub – persönliche All-in-one-App

Installierbare Web-App (PWA) für iPhone, iPad, Mac und Windows. Kein Build-Schritt, reines HTML/CSS/JavaScript.
Alle Daten liegen lokal im Browser des Geräts (Backup per Export/Import in den Einstellungen).

## Module
- **Start**: Termine, Aufgaben, Essen, Einkauf, Märkte, wichtige Mails, Wasser, Gewohnheiten, Wetter
- **Kalender**: Monat/Woche/Liste, Serien (einzelne Termine ändern oder löschen), mehrtägige Termine, Ort, Erinnerungen, Farben, Import/Export (.ics); Aufgaben mit Datum erscheinen mit
- **Aufgaben**: Schnelleingabe („Steuer machen morgen !! #Finanzen“), Priorität, Kategorien, Unteraufgaben, Wiederholung
- **Einkaufsliste**: Mengen/Einheiten („2 kg Kartoffeln“), automatische Sortierung nach Kategorie, Duplikate werden zusammengeführt, Teilen
- **Essensplan**: proteinreicher Wochenplan (Frühstück, Mittag, Abend, Snack), Nährwerte, Tauschen, Favoriten, Zutaten einzeln oder für die ganze Woche auf die Liste
- **Aktien & News**: Watchlist, Indizes, Kurse und News ohne API-Schlüssel. Eine GitHub Action (`.github/workflows/markets.yml`) lädt sie etwa alle 30 Min. nach `data/markets.json`. Optional zusätzlich Finnhub für eigene Symbole in Echtzeit.
- **E-Mails**: Gmail nur lesend, Wichtigkeit nach Regeln (VIP, Schlagwörter, Gmail-„wichtig“), Datum direkt in den Kalender
- **Saison-Designs**: Weihnachten, Silvester, Valentinstag, Ostern, Sommer, Herbst, Halloween (abschaltbar)
- **Neu**: Schnell-Hinzufügen-Knopf, Rückgängig nach Löschen, Feiertage (je Bundesland), Countdowns, Kalender-Import/Export (.ics), 5-Tage-Wetter, eigene Rezepte, Mahlzeiten abhaken mit Protein-/Kalorienbilanz, Aktien-Depot mit Gewinn/Verlust, Fokus-Timer, verschlüsselter Sync über ein privates GitHub-Gist, Einrichtungs-Assistent, Tastenkürzel (n = neu, / = Suche, 1–6 = Bereiche)
- **Spiele**: täglich Wortjagd, Sudoku, Zielzahl und Denk-Test, dazu 2048, Paare, Kopfrechnen, Zahlen merken, Hauptstädte, Umrisse, Flaggen- und Wissensquiz mit XP und Leveln
- **Extras**: Wetter (Open-Meteo), Notizen, Gewohnheiten mit Serien, Wasser-Tracker mit Erinnerung, Suche („/“), Hell/Dunkel

## Einrichtung

### Aktien (Finnhub)
1. Kostenlos registrieren auf https://finnhub.io/register
2. API-Schlüssel im Dashboard kopieren → in der App unter *Aktien* oder *Einstellungen* einfügen.

### Gmail
1. https://console.cloud.google.com → neues Projekt anlegen.
2. *APIs & Dienste → Bibliothek* → „Gmail API“ aktivieren.
3. *OAuth-Zustimmungsbildschirm*: Typ „Extern“, App-Name eintragen, eigene Mailadresse als **Testnutzer** hinzufügen.
4. *Anmeldedaten → OAuth-Client-ID erstellen* → Typ „Webanwendung“, unter *Autorisierte JavaScript-Quellen* die Adresse der App eintragen (z. B. `https://<name>.github.io`).
5. Die Client-ID (`…apps.googleusercontent.com`) in der App unter *E-Mails* einfügen.

Die App fordert nur `gmail.readonly` an. Der Zugangsschlüssel wird nicht gespeichert.

## Lokal starten
```
python3 -m http.server 8000
```

## Daten, Sicherungen und Sync
- `js/services/snapshots.js`: tägliche Sicherung in IndexedDB, die letzten 10 bleiben. Wiederherstellen unter *Einstellungen → Backup*.
- `js/services/sync.js` und `syncmerge.js`: verschlüsselter Abgleich über ein geheimes Gist. Beide Seiten werden anhand des letzten gemeinsamen Stands zusammengeführt. Kurse, News und Mails bleiben auf dem Gerät.

## Tests
```
node --test scripts/tests/*.test.mjs
```
Prüft Wiederholungen, Texteingabe, Beträge, Einkauf, Essensplan, Abos, Aktien, Kalender-Import und das Zusammenführen beim Sync.
```
node scripts/browser-test.mjs
node scripts/browser-test.mjs --klick todos,notes
```
Öffnet die App mit erfundenen Daten in Chromium (braucht Playwright). Die erste Zeile spielt typische Abläufe durch (auch Sync zwischen zwei Geräten, Sicherungen und Start ohne Netz) und prüft alle Bereiche in hell und dunkel auf Abstürze, seitlichen Überlauf, Tasten ohne Namen und zu blasse Schrift. Mit `--klick` wird in den genannten Bereichen jede Art von Taste einmal angetippt.

## Änderungen veröffentlichen
Die App startet auf den Geräten aus dem Speicher. Nach jeder Änderung an `js/`, `styles.css`, `index.html`, `icons/`, `img/` oder `fonts/` deshalb:
```
node scripts/build-sw.mjs
```
Das prüft alle Skripte auf Schreibfehler und vergibt eine neue Version. Ohne diesen Schritt bekommen die Geräte die Änderung nicht. `--check` prüft nur. Dateien in `data/` brauchen das nicht.
