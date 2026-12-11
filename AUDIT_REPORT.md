# Prüfbericht

Stand 11.12.2026, Branch `audit-upgrade`, verglichen mit dem Git-Tag `baseline-vor-audit` (0ee767b).
Geprüft durch Lesen des Quelltexts, automatische Tests und Bedienen der App im Browser.

## Ausgangszustand

Stabil: 38 Frontend-, 58 Backend- und 14 Browsertests bestanden. Das Modell kannte aber nur ebene Decken und genau eine Nutzung je Raum.
Dachgeschosse und offene Wohnküchen ließen sich damit nicht richtig darstellen.

## Befunde

P0 = Datenverlust, Absturz oder Sicherheitslücke. P1 = falsches Ergebnis. P2 = spürbarer Mangel. P3 = Kleinigkeit.

| Nr. | Stufe | Befund | Stand |
|---|---|---|---|
| – | P0 | keiner gefunden | – |
| 1 | P1 | Neue Analyse vergab alle Kennungen neu, die Gestaltung passte nicht mehr | behoben: Wände und Räume am selben Ort behalten ihre Kennung |
| 2 | P1 | Nur ebene Decken, dadurch falsche Flächen und Möbel in der Schräge | behoben |
| 3 | P1 | Nur eine Nutzung je Raum, offene Wohnküchen wurden wie ein Zimmer möbliert | behoben: Nutzungszonen |
| 4 | P1 | Automatische Möblierung prüfte nur die Grundfläche, konnte Wege versperren | behoben: Wegprüfung zwischen den Türen |
| 5 | P1 | Eine Deckenhöhe für die ganze Wohnung | behoben: Höhe je Raum |
| 6 | P1 | Stützen und Schächte fehlten in 3D | behoben, samt Unterzügen |
| 7 | P1 | Dachhinweise in der PDF wurden nicht erwähnt | behoben als Hinweis, es wird nichts geraten |
| 8 | P2 | Mehrgeschossige Wohnungen nicht möglich | offen |
| 9 | P2 | Innentüren stehen immer offen, offene Türblätter halten nicht auf | offen |
| 10 | P2 | Keine Datenbank-Migrationen | offen, bisher unnötig, siehe MIGRATION_GUIDE.md |
| 11 | P2 | Ein Passwort für alle, keine getrennten Konten | offen, vor kommerziellem Betrieb nötig |
| 12 | P2 | Materialien sind gezeichnete Näherungen | offen |
| 13 | P3 | Warnung `THREE.Clock deprecated` aus React Three Fiber | offen, wartet auf Update dort |

Beim Umbau selbst gefunden und vor dem Commit behoben: Fenster ragten über eine niedrige Kniestockwand hinaus.
Jetzt werden sie gekürzt oder weggelassen, und die App nennt die Anzahl.
