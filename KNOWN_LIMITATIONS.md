# Bekannte Grenzen

## Grundriss und Dach

- Nur ein Geschoss. Keine Treppen zum Begehen, keine Maisonette, keine Galerie.
- Dächer mit Kehle (über Eck zusammenlaufend) und runde Wände werden nicht unterstützt.
- Dachschrägen werden nicht aus der Zeichnung erkannt. Die App liest nur Hinweise im Text und bittet, sie einzuzeichnen. Schnitte werden nicht ausgewertet.
- Eine Dachfläche gilt für alle Räume, über die sie reicht.
- Offene Küchen, Loggien und Dielen können bei der Erkennung mit dem Nachbarraum verschmelzen. Gedrehter Text in Scans wird nicht gelesen. Echte Papierscans sind ungetestet.
- Heizkörper, Anschlüsse und Treppen erscheinen nicht in 3D.
- Tür- und Fensterhöhen sind Annahmen (2,10 m, Brüstung 0,90 m, Oberkante 2,20 m, Balkon 1,00 m).
- Nach einer neuen Analyse behalten nur Wände und Räume am selben Ort ihre Gestaltung.
- Die Wohnfläche ist nicht amtlich geprüft.

## Dachfenster

- Keine Herstellerprodukte, keine Aussage zu Statik, Dämmung oder Baurecht. Dachdicke 25 cm ist angenommen.
- Platzieren per Klick und mit Pfeilknöpfen, kein freies Ziehen in 3D.
- Dachbalkon ist nur ein Konzept. Lamellenwinkel, Dekore und die Putzstellung fehlen.
- Sparren sind unbekannt. Geprüft werden nur eingezeichnete Balken, Stützen und Schächte.
- Das Dach außen hat keinen Überstand und keine Rinne, die Deckung ist ausgedacht.
- Die Erkennung im PDF braucht eine Beschriftung im Raum und ist nur an selbst erzeugten PDFs geprüft.
- Tageslicht ist ein vereinfachter Vergleich, siehe [DAYLIGHT_ENGINE.md](DAYLIGHT_ENGINE.md).

## Einrichtung und Material

- Einfache Möbelformen in festen Größen, keine echten Produkte, keine eigenen Möbel oder Texturen.
- Küche: Zeile, Kühlschrank und Insel, keine Planung einzelner Schränke.
- Kosten sind frei geschätzt, nur Material ohne Verschnitt, Arbeit und Lieferung.
- Von Hand gestellte Möbel dürfen sich überschneiden und Türen verstellen.
- Räume ohne Funktion werden nicht automatisch möbliert.
- Materialien sind gezeichnete Näherungen ohne Relief. Wände nur einfarbig, mit farbigen Rechtecken.

## Licht und Begehen

- Höchstens 12 Leuchten gleichzeitig, nur die ersten vier Deckenleuchten werfen Schatten (Stufe Hoch), die übrigen scheinen durch Wände.
- Ort und Norden werden von Hand eingestellt. Kein fotorealistisches Rendern.
- Innentüren stehen immer offen, offene Türblätter halten nicht auf. Türen nach außen sind immer zu.

## KI, Varianten, Betrieb

- KI: ein Wunsch je Anfrage, kein Gespräch. Decken kann sie nicht ändern. Der echte Aufruf ist ungetestet.
- Einzelne Möbel lassen sich nicht zwischen Varianten übertragen. Kein Änderungsprotokoll außer Rückgängig.
- Ein Passwort für alle, keine getrennten Konten. Abmelden löscht nur das Cookie im Browser.
- Eine Analyse gleichzeitig. Keine Datenbank-Migrationen. Docker ungetestet.
