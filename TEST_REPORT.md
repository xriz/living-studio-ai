# Testbericht

Stand 11.12.2026. Alle Zahlen sind gemessen.

| Prüfung | vorher | nachher |
|---|---|---|
| Frontend (`npm test`) | 38 bestanden | 62 bestanden |
| Backend (`uv run pytest`) | 58 bestanden | 70 bestanden |
| Browser (`npm run e2e`, Chrome) | 14 bestanden | 16 bestanden |
| TypeScript, Lint | sauber | sauber |
| Produktions-Build | nicht gemessen | erfolgreich |
| `npm audit` | nicht gemessen | 0 bekannte Lücken |
| Gespeicherte Projekte aus der eigenen Datenbank | – | 3 von 3 Plänen und 1 von 1 Designbuch gültig, nur gelesen |

## Die zwölf Testwohnungen

„Teilweise“ heißt: Die Kernregel ist geprüft, aber nicht die ganze beschriebene Wohnung.

| Nr. | Wohnung | Stand | Wodurch |
|---|---|---|---|
| 01 | Klassisch | geprüft | Beispielwohnung, alle Testarten |
| 02 | Offener Grundriss | geprüft | Zonen in `attic.test.ts`, Erkennung in `test_analyze.py`, Browsertest |
| 03 | Loft | teilweise | nur der Vorschlag der Zonen, keine eigene Wohnung |
| 04 | Satteldach | geprüft | Beispiel Dachgeschoss |
| 05 | Gauben | geprüft | Beispiel Dachgeschoss |
| 06 | Dachgeschoss mit offenem Wohnen | geprüft | Beispiel Dachgeschoss, Browsertest |
| 07 | Maisonette | **nicht möglich** | mehrere Geschosse fehlen |
| 08 | Komplexer Grundriss | teilweise | L-Formen, schräge Wände und Walmdächer mit Zufallswerten, keine runden Wände und Kehlen |
| 09 | Unvollständige PDF | geprüft | fehlender Maßstab, defekte Datei, Plan ohne Wände |
| 10 | Gescanntes Dachgeschoss | teilweise | nachgestellte Scans und Dachhinweise im Text getrennt, kein echter Papierscan |
| 11 | Altes Projekt | geprüft | `test_app.py` und die echten gespeicherten Projekte |
| 12 | Materialien | teilweise | Böden und Farben im Browsertest, kein Bildvergleich mit Referenzen |

## Regeln mit Zufallswerten

Die Deckenteile ergeben zusammen genau die Raumfläche, auch mit Walm, Gauben und L-Form.

## Nicht ausgeführt

- Echter KI-Aufruf: kein Zugang, kostet Geld.
- Docker und Wiederherstellen einer Sicherung: Docker ist hier nicht installiert.
- `pip-audit`: lief auf diesem Rechner nicht durch.
- Erneute Messung an den öffentlichen Grundrissen aus Phase 2.
- Firefox, Safari, echte Handys, Bildvergleiche, Last mit vielen Benutzern.
