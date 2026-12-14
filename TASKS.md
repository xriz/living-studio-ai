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

## Phase 9: fertig

- [x] Systemprüfung mit Sicherungspunkt und eigenem Branch ([AUDIT_REPORT.md](AUDIT_REPORT.md))
- [x] Dachschrägen, Gauben, Dachfenster, Höhenzonen, Wohnfläche, Begehen mit Ducken
- [x] Nutzungszonen in offenen Räumen
- [x] Wege, Kopfhöhe und mehrere Anordnungen bei der Möblierung
- [x] Gestaltung bleibt bei einer neuen Analyse erhalten
- [ ] Mehrere Geschosse, Treppen, Dächer mit Kehle
- [ ] Dachschrägen aus der Zeichnung erkennen
- [ ] Materialien mit Relief, eigene Texturen
- [ ] Möbel zwischen Varianten übertragen
- [ ] `pip-audit` und Messung an den öffentlichen Grundrissen wiederholen

## Phase 10: fertig

- [x] Dachfenster als 3D-Bauteile mit echter Öffnung, 13 Bauarten, Kombinationen, Materialien
- [x] Platzieren per Klick, Vorschläge, Prüfung, Übernahme in den Grundriss
- [x] Öffnen mit Animation und Kollision, Sonnenschutz innen und außen
- [x] Tageslichtkarte, Sonnenstunden, Blendung
- [x] Erkennung im PDF, KI-Assistent, Dachansicht von außen
- [ ] Erkennung an PDFs echter Architekten prüfen
- [ ] Ziehen mit der Maus statt Klick, Lamellenwinkel, Dekore
- [ ] Katalog echter Hersteller (braucht deren Daten und Erlaubnis)

Bekannte Einschränkungen: [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)
