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

## Phase 2: fertig

- [x] Zeitlimit und eigener Prozess für Hochladen, Seitenbild und Analyse
- [x] Messung an öffentlichen Grundrissen (siehe ROADMAP)
- [x] Wände mit angebauten Schächten, kurze Wandstücke neben Türen
- [x] Mehrschichtige und farbige Wände
- [x] Breite Öffnungen und Glasfronten in Außenwänden
- [x] Schräge Wände mit Türen und Fenstern
- [x] Maßketten als Maßstab
- [x] Logos, Legenden und Farbbalken nicht als Wände erkennen
- [x] Um 90 Grad gedrehten Text lesen (Vektor-PDF)
- [x] Scans mit Rauschen und leichter Schieflage

## Phase 3: fertig

- [x] Türblätter mit Zarge, nach Anschlag und Öffnungsseite aus dem Plan
- [x] Wohnungstür geschlossen, man kann die Wohnung nicht mehr verlassen
- [x] Fußleisten in allen Innenräumen
- [x] Balkone und Terrassen: Brüstung, keine Decke, eigener Boden
- [x] Vogelperspektive („Von oben“)
- [x] Minimap beim Begehen mit Position und Blickrichtung

## Phase 4: fertig

- [x] Möbelbibliothek mit 22 Möbeln, hinzufügen, ziehen, drehen, entfernen
- [x] Automatische Möblierung je Raum oder Wohnung nach Raumfunktion
- [x] Drei Stile für Wände, Böden und Möbelfarben
- [x] Wandflächen: farbige Rechtecke je Wandseite
- [x] Möbel halten beim Begehen auf

## Phase 5: fertig

- [x] Sonnenstand nach Uhrzeit, Monat und Nordrichtung, mit Dämmerung und Nacht
- [x] Decken- und Stehleuchten, auch bei der automatischen Möblierung
- [x] Qualitätsstufen Niedrig, Mittel, Hoch

## Phase 6: fertig

- [x] Bis zu 12 Designvarianten je Projekt: umbenennen, duplizieren, löschen, rückgängig
- [x] Varianten liegen in der Datenbank, die Beispielwohnung weiter im Browser
- [x] Vergleich zweier Varianten nebeneinander mit gemeinsamer Kamera, auch beim Begehen
- [x] KI-Assistent: Wunsch eingeben, der Vorschlag wird eine neue Variante
- [ ] KI-Assistent mit echtem Zugang ausprobieren

## Phase 7: fertig

- [x] Mengen je Raum: Boden, Wände ohne Türen und Fenster, Fußleisten
- [x] Kosten mit eigenen Preisen, auch im Vergleich der Varianten
- [x] Export: Bericht als PDF (über den Druckdialog), Tabelle (CSV), Bild (PNG), 3D-Modell (GLB)
- [x] Präsentation im Vollbild, Raum für Raum, mit Bild-auf und Bild-ab

## Phase 8: bis auf den Server fertig

- [x] Anmeldung mit einem gemeinsamen Passwort, Sperre nach 10 Fehlversuchen, Abmelden
- [x] Schutz vor fremden Webseiten (CSRF, DNS-Rebinding), auch beim lokalen Betrieb
- [x] Ohne Passwort startet das Backend nicht für eine öffentliche Domain
- [x] Docker, HTTPS über Caddy, Anleitung für Betrieb und Sicherung
- [ ] Docker auf einem echten Server testen, samt Wiederherstellen einer Sicherung
- [ ] Veröffentlichen

## Bekannte Einschränkungen

- [ ] Vorgegebene Preise sind frei geschätzt. Nur Material, ohne Verschnitt, Arbeit und Lieferung
- [ ] Wandflächen zählen ohne Fensterlaibungen, farbige Flächen kommen zur Wand dazu
- [ ] Sonnenstand gilt für die Mitte Deutschlands, die Nordrichtung wird von Hand eingestellt
- [ ] Höchstens 12 Leuchten leuchten gleichzeitig. Nur die ersten vier Deckenleuchten werfen Schatten (Stufe Hoch), die übrigen scheinen durch Wände
- [ ] Grundrisserkennung: offene Küchen, Loggien und Dielen können mit dem Nachbarraum verschmelzen, gedrehter Text in Scans wird nicht gelesen
- [ ] Noch keine echten Papierscans getestet, nur nachgestellte
- [ ] Räume ohne zugewiesene Funktion werden nicht automatisch möbliert
- [ ] Möbel sind einfache Formen in festen Größen, keine echten Produkte
- [ ] Von Hand gestellte Möbel dürfen sich überschneiden und Türen verstellen
- [ ] Ein Passwort für alle, keine getrennten Konten. Abmelden löscht nur das Cookie im Browser
- [ ] Keine Datenbank-Migrationen: Ändern sich später Tabellen, muss man sie von Hand anpassen
- [ ] Wird ein Grundriss neu analysiert, passt die alte Gestaltung nicht mehr
- [ ] KI-Assistent: ein Wunsch je Anfrage, kein Gespräch. Er wählt Farben, Böden und Möbel, die Plätze wählt die App
- [ ] Innentüren stehen immer offen, und man kann durch das offene Türblatt hindurchgehen
- [ ] Eine Tür nach außen ist immer zu. Fehlt ein Raum im Grundriss, gilt das auch für die Tür dorthin
- [ ] Tür- und Fensterhöhen sind Annahmen (2,10 m, Brüstung 0,90 m, Oberkante 2,20 m, Balkon 1,00 m)
- [ ] Ergänzte Elemente (Heizkörper, Schächte, Treppen) erscheinen noch nicht in 3D
- [ ] Wandfarben und Böden sind Näherungen, keine echten Produkte
- [ ] Warnung `THREE.Clock deprecated` in der Konsole, kommt aus React Three Fiber
