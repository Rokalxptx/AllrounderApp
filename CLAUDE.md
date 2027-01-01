# Hub (Allrounder-App)

- Nach jeder Änderung an `js/`, `styles.css`, `look.css`, `index.html`, `icons/`, `img/` oder `fonts/`: `node scripts/build-sw.mjs` ausführen und `sw.js` + `index.html` mit committen. Der Service Worker liefert die App aus dem Speicher; ohne neue Version sehen die Geräte die Änderung nie.
- Kein `backdrop-filter` auf Karten oder anderen Elementen, die oft vorkommen: das ruckelt auf dem iPhone. Nur Leisten, Fenster und Meldungen nutzen ihn.
- Neu zeichnen nach Hintergrund-Laden mit `refreshBg('bereich')` aus `js/app.js`, nicht mit `refresh()`. So geht getippter Text nicht verloren und das Scrollen springt nicht.
- Suchfelder in einer Ansicht: `redrawAround()` aus `js/ui.js` statt `refresh()`.
