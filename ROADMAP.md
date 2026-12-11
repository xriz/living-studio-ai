# Roadmap

Jede Phase wird erst abgeschlossen, wenn ihre Tests bestehen.

| Phase | Inhalt | Stand |
|---|---|---|
| 1 | Fundament: Oberfläche, Projekte, 3D-Beispielwohnung, Orbit, Begehung, Wandfarben, Böden | **fertig** |
| 2 | Grundrisserkennung an echten PDFs absichern | **in Arbeit**, erste echte Pläne gemessen |
| 3 | 3D-Architektur: Türblätter, Fußleisten, Balkone, Vogelperspektive, Minimap | **fertig** |
| 4 | Einrichtung: Möbelbibliothek, automatische Möblierung, Stile, Wandflächeneditor | offen |
| 5 | Licht und Darstellung: Sonnenstand, Leuchten, Qualitätsstufen | offen |
| 6 | KI-Assistent, Designvarianten, Vergleich | offen, braucht einen kostenpflichtigen API-Schlüssel |
| 7 | Export, Mengen und Kosten, Präsentation | offen |
| 8 | Betrieb: Anmeldung, Docker, Deployment, Sicherheitsprüfung | offen, **Pflicht vor jeder Veröffentlichung** |

## Empfohlener nächster Schritt: Phase 2

Alle weiteren Phasen bauen auf der Geometrie aus der PDF auf. Vorgehen:

1. Drei bis fünf echte Grundrisse sammeln (Vektor, Scan, möbliert).
2. Je Plan festhalten, was erkannt wurde und was fehlt.
3. Die häufigsten Lücken schließen.

### Messung vom 10.12.2026

Drei öffentliche Vektor-Grundrisse, Räume mit passender Fläche:

| Plan | vorher | jetzt | offen |
|---|---|---|---|
| 5-Zimmer-Wohnung, 1:75 | 1 | 7 | Flur, Diele, HWR |
| 3-Zimmer-Wohnung, 1:100 | 3 | 3 | Wohnen, Diele, Duschbad: Glasfront und breite Öffnungen |
| Wohnhausanlage, farbige Schichtwände, Text gedreht | 0, kein Maßstab | 1 bis 2, Maßstab erkannt | mehrschichtige Wände, Fenster |

Schräge Wände und Maßketten kamen in keinem der drei Pläne vor.
