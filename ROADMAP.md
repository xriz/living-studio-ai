# Roadmap

Jede Phase wird erst abgeschlossen, wenn ihre Tests bestehen.

| Phase | Inhalt | Stand |
|---|---|---|
| 1 | Fundament: Oberfläche, Projekte, 3D-Beispielwohnung, Orbit, Begehung, Wandfarben, Böden | **fertig** |
| 2 | Grundrisserkennung an echten PDFs absichern | Basis vorhanden, an echten Plänen ungeprüft |
| 3 | 3D-Architektur: Türblätter, Fußleisten, Balkone, Vogelperspektive, Minimap | offen |
| 4 | Einrichtung: Möbelbibliothek, automatische Möblierung, Stile, Wandflächeneditor | offen |
| 5 | Licht und Darstellung: Sonnenstand, Leuchten, Qualitätsstufen | offen |
| 6 | KI-Assistent, Designvarianten, Vergleich | offen, braucht einen kostenpflichtigen API-Schlüssel |
| 7 | Export, Mengen und Kosten, Präsentation | offen |
| 8 | Betrieb: Anmeldung, Docker, Deployment, Sicherheitsprüfung | offen, **Pflicht vor jeder Veröffentlichung** |

## Empfohlener nächster Schritt: Phase 2

Alle weiteren Phasen bauen auf der Geometrie aus der PDF auf. Vorgehen:

1. Drei bis fünf echte Grundrisse sammeln (Vektor, Scan, möbliert).
2. Je Plan festhalten, was erkannt wurde und was fehlt.
3. Die häufigsten Lücken schließen. Wahrscheinlich sind das schräge Wände, kurze Wandstücke und Maßketten.
