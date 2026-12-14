# Dachfenster: Aufbau

## Grundregel

Bestand und Vorschlag sind getrennt gespeichert. Nur ein Klick des Benutzers macht aus einem Vorschlag Architektur.

| Was | Wo gespeichert | Gilt für |
|---|---|---|
| Bestätigte Fenster | `plan.roof_openings`, `kind: "skylight"` | alle Varianten |
| Vorschläge | `design.windows` | eine Variante |
| Aussehen und Zustand (Rahmen, Glas, geöffnet, Sonnenschutz) | `design.looks[Fenster-ID]` | eine Variante |
| Im PDF gelesene Fenster | `plan.roof_hints` | bis sie eingesetzt oder verworfen werden |

Ein Vorschlag mit der ID eines bestätigten Fensters ersetzt es in dieser Variante. Mit `removed` ist das Entfernen vorgeschlagen.
„Vorschläge in den Grundriss übernehmen“ fragt nach und lehnt ungültig liegende Fenster ab.

## Felder eines Fensters

| Feld | Bedeutung |
|---|---|
| `roof_id` | Dachfläche, leer = ebene Decke |
| `offset`, `width` | Mitte und Breite entlang der Kniestocklinie |
| `start`, `depth` | Abstand vom Kniestock und Tiefe, von oben gesehen. Wahre Höhe = `depth` / cos(Neigung) |
| `model` | Bauart, siehe [ROOF_WINDOW_CATALOG.md](ROOF_WINDOW_CATALOG.md) |
| `cols`, `rows`, `gap` | Flügel nebeneinander, übereinander, Abstand |
| `extension` | senkrechtes Element im Kniestock, feste untere oder obere Reihe |
| `source`, `confidence` | Herkunft (PDF, Benutzer, Vorschlag) und Sicherheit |

Alle neuen Felder haben Vorgabewerte. Alte Projekte öffnen sich ohne Umwandlung.

## Dateien

| Datei | Aufgabe |
|---|---|
| `frontend/src/lib/skylight.ts` | Katalog, Lage, Prüfung, Vorschläge, Tageslicht. Reine Rechnung, ohne 3D |
| `frontend/src/components/RoofWindows.tsx` | 3D: Laibung, Rahmen, Flügel, Glas, Abdeckung, Sonnenschutz, Dachhaut, Wärmekarte |
| `frontend/src/components/RoofPanels.tsx` | Bedienfelder im Studio |
| `frontend/src/components/Flat.tsx` | Öffnung in der Decke, Platzieren per Klick, Umgebung, Kollision |
| `frontend/src/components/Editor.tsx` | Fenster im Grundriss, Hinweise aus dem PDF |
| `backend/analyze.py` (`_skylights`) | Erkennung im PDF |
| `backend/assistant.py`, `frontend/src/lib/proposal.ts` | KI-Assistent |

## Geometrie

- Jedes Fenster hat ein eigenes Achsenkreuz: Ursprung in der Mitte auf der Zimmerdecke, X seitlich, Y die Schräge hinauf, Z nach außen.
- Decke und Dachhaut werden wirklich ausgeschnitten. Deshalb fallen Sonne und Schatten ohne Trick durch das Loch.
- Die Laibung geht oben waagerecht und unten senkrecht auf, wenn das Dach Platz lässt, sonst rechtwinklig.
- Die Dachdicke von 25 cm ist eine Annahme.
- Dachfenster ändern weder Wände noch Räume oder Höhen. Nur das senkrechte Element im Kniestock löst eine Neuberechnung aus.

## Prüfung

Fehler (Fenster wird rot, nicht übernehmbar): ragt über Dachfläche, Raum oder Gaube hinaus, überschneidet ein anderes Fenster oder einen Balken, Bauart passt nicht zu Schräge oder ebener Decke.
Warnungen: unter 10 cm Abstand, Neigung unter 15 Grad, Griff über 2,20 m, senkrechtes Element nicht am Kniestock.
Keine Prüfung sagt, dass ein Fenster gebaut werden darf. Sparren, Statik, Dämmung und Baurecht kennt die App nicht.

## PDF-Erkennung

Gesucht werden Beschriftungen wie DFF, DWF, Dachflächenfenster, VELUX, Roto, FAKRO, Lichtkuppel und Dachausstieg innerhalb der erkannten Räume, dazu eine Größe wie `78/118` und das kleinste Rechteck darum, auch gestrichelt.

| Gefunden | Sicherheit |
|---|---|
| Beschriftung, Größe und Rechteck | 0,8 |
| Beschriftung und eines von beiden | 0,6 |
| nur Beschriftung | 0,3 |

„DF“ allein zählt nur mit Größe oder Rechteck. Ein eingesetztes Fenster bleibt als „aus dem PDF“ gekennzeichnet.

## KI-Assistent

Gesendet wird zusätzlich nur je Raum die Fläche unter Schrägen und die Zahl der Dachfenster. Die KI nennt Wünsche (Anzahl, Bauart, Rahmen, Sonnenschutz), den Platz wählt und prüft die App. Das Ergebnis ist immer eine neue Variante mit Vorschlägen.

## Echte Herstellerdaten anbinden

Der Katalog ist eine Liste mit Schlüsseln (`MODELS`, `SIZES`). Für echte Produkte braucht es:

1. Erlaubnis des Herstellers und Lizenz für Daten, Bilder und 3D-Modelle
2. je Produkt: Artikelnummer, Außenmaß, Rohbaumaß, zulässige Neigung, Lichttransmission, Zubehör, Stand der Daten
3. ein Feld `product` am Fenster, das auf diese Daten zeigt. `model` bleibt als neutraler Ersatz
4. Prüfung der Neigung und Maße je Produkt statt der heutigen allgemeinen Warnungen
