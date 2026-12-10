# Aufgaben

## Phase 1: fertig

- [x] Architektur, Roadmap und Aufgaben dokumentiert
- [x] Next.js, TypeScript, Tailwind CSS, Three.js, React Three Fiber
- [x] Projektübersicht und PDF-Upload
- [x] 3D-Beispielwohnung, deutlich als Beispieldaten gekennzeichnet
- [x] Orbit-Kamera
- [x] Begehung mit Tastatur, Maus und Touch, Kollision mit Wänden und Fenstern
- [x] Wandfarbe je Wandseite oder Raum, Bodenmaterial je Raum
- [x] Rückgängig, Wiederholen, Speicherung im Browser
- [x] Bestätigte Grundrisse in 3D öffnen
- [x] Automatische Tests und Startanleitung

## Phase 2: als Nächstes

- [ ] Echte Grundrisse testen (PDFs werden gebraucht)
- [ ] Schräge Wände erkennen
- [ ] Wandstücke unter 55 cm erkennen
- [ ] Maßketten lesen
- [ ] Zeitlimit und eigener Prozess für die PDF-Analyse

## Bekannte Einschränkungen

- [ ] Keine Anmeldung, nur für den lokalen Betrieb
- [ ] Gestaltung liegt nur im Browser, nicht in der Datenbank. Wird ein Grundriss neu analysiert, passt die alte Gestaltung nicht mehr
- [ ] Türen sind offene Durchgänge ohne Türblatt. Man kann die Wohnung durch die Haustür verlassen
- [ ] Tür- und Fensterhöhen sind Annahmen (2,10 m, Brüstung 0,90 m, Oberkante 2,20 m)
- [ ] Ergänzte Elemente (Heizkörper, Schächte, Treppen) erscheinen noch nicht in 3D
- [ ] Wandfarben und Böden sind Näherungen, keine echten Produkte
- [ ] Docker fehlt, weil es auf dem Entwicklungsrechner nicht geprüft werden kann
- [ ] Warnung `THREE.Clock deprecated` in der Konsole, kommt aus React Three Fiber
