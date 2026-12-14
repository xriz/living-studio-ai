# Tageslicht

**Das ist eine vereinfachte Darstellung zum Vergleichen, keine physikalische Simulation und kein Nachweis.** Die App nennt keine Lux-Werte.

## Darstellung in 3D

| Licht | Wie |
|---|---|
| Sonne | Schattenkarte durch die echten Öffnungen. Läden, Rollos und Fensterrahmen werfen Schatten |
| Himmel | Je Fenster im Raum des Besuchers ein weicher Strahler ohne Schatten, höchstens 6, Stärke nach Glasfläche und Durchlässigkeit |
| Grundhelligkeit | Beim Begehen nach dem Anteil von Glas zu Boden im Raum |
| Bewölkt | Sonne stark gedämpft, kein Sonnenball |

Ort, Datum, Uhrzeit und Nordrichtung bestimmen den Sonnenstand. Häuser und Bäume draußen sind erfunden und so gekennzeichnet.

## Auswertung am Boden

| Anzeige | Rechnung |
|---|---|
| Himmelslicht | Anteil des bedeckten Himmels (CIE), der durch die Fenster auf eine 85 cm hohe Fläche fällt, Raster 30 cm. Jedes Fenster zählt als 9 Punkte |
| Sonne jetzt | Trifft die Sonne in diesem Moment durch ein Fenster? |
| Sonnenstunden | dieselbe Frage über den ganzen Tag |
| Glas zu Boden | durchlässige Glasfläche geteilt durch Bodenfläche |
| dunkel | Anteil des Bodens mit unter 1 % Himmelslicht |
| Blendung | Stunden direkter Sonne am 21. des Monats auf Fernseher und Schreibtisch |

Durchlässigkeit = Glas × Sonnenschutz innen × Sonnenschutz außen, je nach Stellung, siehe [ROOF_WINDOW_CATALOG.md](ROOF_WINDOW_CATALOG.md).
Varianten lassen sich nebeneinander ansehen, die Auswertung läuft je Variante.

## Was fehlt

- Reflexionen an Wänden, Decke und Boden: echte Räume sind heller
- Verschattung durch Nachbarhäuser, Bäume und eigene Gauben in der Auswertung
- Licht durch Innentüren aus Nachbarräumen
- Streuung durch Milchglas und Stoffe, Wärmeeintrag

## Automatischer Vorschlag

Fehlt einem Raum Glas bis etwa einem Achtel der Bodenfläche, schlägt die App bis zu vier Fenster vor. Das Achtel ist eine Faustregel und keine Aussage zur Bauordnung. Gesucht wird über Küche, Esstisch, Schreibtisch oder Sofa, mit Oberkante um 2,05 m. Vorgeschlagen wird nur, was die Prüfung besteht.
