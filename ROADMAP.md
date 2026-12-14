# Roadmap

Jede Phase wird erst abgeschlossen, wenn ihre Tests bestehen.

| Phase | Inhalt | Stand |
|---|---|---|
| 1 | Fundament: Oberfläche, Projekte, 3D-Beispielwohnung, Orbit, Begehung, Wandfarben, Böden | **fertig** |
| 2 | Grundrisserkennung an echten PDFs absichern | **fertig**, von Hand prüfen bleibt nötig |
| 3 | 3D-Architektur: Türblätter, Fußleisten, Balkone, Vogelperspektive, Minimap | **fertig** |
| 4 | Einrichtung: Möbelbibliothek, automatische Möblierung, Stile, Wandflächeneditor | **fertig** |
| 5 | Licht und Darstellung: Sonnenstand, Leuchten, Qualitätsstufen | **fertig** |
| 6 | KI-Assistent, Designvarianten, Vergleich | **fertig**, der echte KI-Aufruf ist mangels Zugang ungetestet |
| 7 | Export, Mengen und Kosten, Präsentation | **fertig** |
| 8 | Betrieb: Anmeldung, Docker, Deployment, Sicherheitsprüfung | Anmeldung und Prüfung **fertig**, Docker geschrieben, aber **vor der Veröffentlichung auf einem Server testen** |
| 9 | Dachgeschosse und offenes Wohnen, Prüfung des ganzen Systems | **fertig** auf Branch `audit-upgrade`, Grenzen in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) |
| 10 | Dachfenster und Tageslicht | **fertig** auf Branch `audit-upgrade`, Prüfung in [ROOF_WINDOW_TEST_REPORT.md](ROOF_WINDOW_TEST_REPORT.md) |

## Nächste Schritte, vorgeschlagene Reihenfolge

1. Eigene Grundrisse mit Dachfenstern und ein echtes Dachgeschoss von Hand prüfen
2. KI-Assistent mit echtem Zugang, Docker und Sicherung auf einem Server testen
3. Mehrere Geschosse und Treppen
4. Türen öffnen und schließen, Dächer mit Kehle
5. Echte Materialien und Möbel mit geklärten Lizenzen
6. Für ein kommerzielles Angebot: Benutzerkonten, Datenschutz, Warteschlange für Analysen

## Phase 2: Messung vom 11.12.2026

Öffentliche Vektor-Grundrisse, Räume mit ungefähr passender Fläche:

| Plan | am Anfang | jetzt | offen |
|---|---|---|---|
| 5-Zimmer-Wohnung, 1:75 | 1 | 7 | Flur und Diele verschmelzen, HWR fehlt |
| 3-Zimmer-Wohnung, 1:100 | 3 plus Balkon | 4 plus Balkon | Wohnen, Kochen und Loggia verschmelzen, Duschbad zu klein |
| Wohnhausanlage Top 2/2, farbige Schichtwände | 0, kein Maßstab | 6 | Gang und WC verschmelzen |

Alle 23 Seiten dieser Pläne lassen sich bestätigen, in 3D öffnen und möblieren.
