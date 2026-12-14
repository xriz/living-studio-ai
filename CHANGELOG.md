# Änderungen

## Dachfenster und Tageslicht (Branch `audit-upgrade`, 11.12.2026)

Neu:
- Dachfenster als echte Bauteile: 13 Bauarten, Kombinationen, Rahmen, Glas, Laibung, Sonnenschutz, animiertes Öffnen
- Platzieren per Klick, automatische Vorschläge, Prüfung ungültiger Lagen, Übernahme in den Grundriss nach Rückfrage
- Tageslichtkarte, Sonnenstunden, Blendung, Ort und Bewölkung, Umgebung draußen
- Dach von außen mit Deckung, Flachdachfenster in ebenen Decken
- Das PDF wird nach Dachfenstern durchsucht, der KI-Assistent kann sie vorschlagen und ändern

Geändert:
- Beim Begehen hängt die Helligkeit von Glasfläche und Sonnenschutz des Raums ab
- Möbel ab 1 m Höhe stehen nicht mehr unter Dachfenstern

## Dachgeschoss und offenes Wohnen (Branch `audit-upgrade`, 11.12.2026)

Neu:
- Dachschrägen, Gauben, Dachfenster und Unterzüge im Editor und in 3D, Raumhöhe je Raum
- Höhenzonen, Schnitt und geschätzte Wohnfläche, Ducken und Augenhöhe beim Begehen
- Nutzungszonen in offenen Räumen: vorschlagen, teilen, verbinden, gemeinsam möblieren, eigene Böden und Leuchten
- Mehrere Anordnungen je Raum, Kochinsel, Sideboard, Einbauschrank, Teppich
- Böden Eiche Fischgrät und Fliese 60 × 120, Gestaltung von Decken und Schrägen
- Beispiel Dachgeschoss unter `/demo/dach`

Behoben:
- Eine neue Analyse verwirft nicht mehr die Gestaltung
- Automatisch gestellte Möbel versperren keine Wege mehr
- Stützen und Schächte sind in 3D sichtbar und halten auf

Geändert:
- Die Deckenleuchte hängt über dem Esstisch
- Deckenunterseiten sind heller, weil der Boden Licht zurückwirft

## Frühere Phasen

Phase 1 bis 8: siehe [ROADMAP.md](ROADMAP.md).
