# Dachfenster: Testbericht

Stand 11.12.2026, Branch `audit-upgrade`, noch nicht eingecheckt.

## Ergebnis

| Prüfung | Ergebnis |
|---|---|
| Backend (`uv run pytest`) | 72 bestanden |
| Frontend (`npm test`) | 78 bestanden |
| Browser (`npm run e2e`) | 18 bestanden |
| TypeScript, Lint, Produktions-Build | ohne Fehler |
| Gespeicherte echte Projekte | 3 von 3 Grundrissen und 1 von 1 Gestaltungen gültig |

## Die 18 Testfälle

R = Rechentest (`frontend/src/lib/skylight.test.ts`), B = Browsertest, P = Backendtest, A = am Bild angesehen.

| Nr. | Fall | Wie geprüft | Ergebnis |
|---|---|---|---|
| 01 | Satteldach, ein Schwingfenster | R, B, A | bestanden |
| 02 | zwei Fenster nebeneinander | R | bestanden |
| 03 | offener Wohnraum, drei Fenster | R | bestanden |
| 04 | Fenster über der Küche | R (Lage in der Zone) | bestanden. Die genaue Lage über der Arbeitsplatte prüft kein Test |
| 05 | Panorama | R, A | bestanden |
| 06 | Dachbalkon | R | bestanden, nur als Konzept. Nicht am Bild geprüft |
| 07 | senkrechtes Element | R | bestanden. Nicht am Bild geprüft |
| 08 | Verdunkelung geschlossen | R | bestanden |
| 09 | Rollladen halb | R, B (ganz geschlossen) | bestanden |
| 10 | Dach mit Gaube | R, A | bestanden. Dächer mit Kehle werden nicht unterstützt |
| 11 | verschiedene Neigungen | R | bestanden |
| 12 | ungültige Lage | R, B | bestanden |
| 13 | Balken im Weg | R | bestanden, nur eingezeichnete Balken |
| 14 | offener Flügel stößt an | R | bestanden. Geprüft für Schwing- und Hochschwingfenster, andere öffnen nach außen |
| 15 | Tageslichtvergleich | R, B | bestanden, als Vergleich ohne Messung |
| 16 | PDF mit Dachfenstern | P, B | bestanden, **nur an selbst erzeugten PDFs** |
| 17 | PDF mit Schräge ohne Fenster | P | bestanden, nichts wird erfunden |
| 18 | Speichern, laden, alte Projekte | R, P, B | bestanden |

## Leistung

Intel Core i7-8569U, Iris Plus 655, Chrome ohne Fenster, 1280 × 800, Produktions-Build, Beispiel Dachgeschoss mit zwei Dachfenstern.

| Messung | Wert |
|---|---|
| Bilder je Sekunde, Orbit und Dach von außen | 60 (Obergrenze) |
| mit offenen Fenstern und Tageslichtkarte | 58 |
| beim Begehen | 60 |
| bis zur 3D-Ansicht | 1,0 bis 1,1 s (vorher 0,6 bis 0,8 s) |
| JavaScript, komprimiert | 438 KB (vorher 422 KB) |
| Fenster vorschlagen | 18 ms |
| Tageslichtkarte, ganze Wohnung | 31 ms |
| Ganze Beispielwohnung möblieren | 109 ms (vorher 91 bis 95 ms) |

Während der Messung liefen weitere Programme, kleine Unterschiede sind nicht aussagekräftig.

## Nicht geprüft

- PDFs echter Architekten mit Dachfenstern
- KI-Assistent mit echtem Aufruf (kostet Geld, kein Zugang). Antworten sind nachgestellt
- viele Fenster zugleich (über drei), Handys, Safari, Firefox
- Tageslichtwerte gegen eine anerkannte Software
