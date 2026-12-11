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

## Phase 2: in Arbeit

- [x] Zeitlimit und eigener Prozess für die PDF-Analyse
- [x] Erste Messung an drei öffentlichen Grundrissen (nur Vektor, siehe ROADMAP)
- [x] Wände mit angebauten Schächten, kurze Wandstummel neben Türen
- [x] Logos, Legenden und Farbbalken nicht als Wände erkennen
- [x] Um 90 Grad gedrehten Text lesen
- [ ] Mehrschichtige, farbige Wände erkennen (Mauerwerk mit Dämmung)
- [ ] Glasfronten und breite Öffnungen schließen, damit Räume nicht verschmelzen
- [ ] Eigene Grundrisse und Scans testen (PDFs werden gebraucht)
- [ ] Schräge Wände erkennen
- [ ] Wandstücke unter 55 cm erkennen
- [ ] Maßketten lesen

## Phase 3: fertig

- [x] Türblätter mit Zarge, nach Anschlag und Öffnungsseite aus dem Plan
- [x] Wohnungstür geschlossen, man kann die Wohnung nicht mehr verlassen
- [x] Fußleisten in allen Innenräumen
- [x] Balkone und Terrassen: Brüstung, keine Decke, eigener Boden
- [x] Vogelperspektive („Von oben“)
- [x] Minimap beim Begehen mit Position und Blickrichtung

## Bekannte Einschränkungen

- [ ] Keine Anmeldung, nur für den lokalen Betrieb
- [ ] Gestaltung liegt nur im Browser, nicht in der Datenbank. Wird ein Grundriss neu analysiert, passt die alte Gestaltung nicht mehr
- [ ] Innentüren stehen immer offen, und man kann durch das offene Türblatt hindurchgehen
- [ ] Eine Tür nach außen ist immer zu. Fehlt ein Raum im Grundriss, gilt das auch für die Tür dorthin
- [ ] Tür- und Fensterhöhen sind Annahmen (2,10 m, Brüstung 0,90 m, Oberkante 2,20 m, Balkon 1,00 m)
- [ ] Ergänzte Elemente (Heizkörper, Schächte, Treppen) erscheinen noch nicht in 3D
- [ ] Wandfarben und Böden sind Näherungen, keine echten Produkte
- [ ] Docker fehlt, weil es auf dem Entwicklungsrechner nicht geprüft werden kann
- [ ] Warnung `THREE.Clock deprecated` in der Konsole, kommt aus React Three Fiber
