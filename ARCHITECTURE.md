# Architektur

## Überblick

```
Browser (Next.js, React)                     Backend (FastAPI)              Ablage
┌───────────────────────────┐   /api/*   ┌───────────────────────┐   ┌────────────────────┐
│ Startseite, Editor        │ ─────────▶ │ app.py      API       │──▶│ PostgreSQL         │
│ 3D-Studio (Three.js, R3F) │            │ analyze.py  Analyse   │   │ Dateien (PDF, PNG) │
└───────────────────────────┘            └───────────────────────┘   └────────────────────┘
```

Next.js leitet `/api/*` an das Backend weiter. Der Browser spricht daher nur mit einer Adresse.
Im Docker-Betrieb steht Caddy davor (HTTPS) und leitet `/api/*` direkt an das Backend. Nur Caddy ist von außen erreichbar.

## Ordner

```
backend/
  app.py            API, Datenbankmodell, Prüfung aller Eingaben
  auth.py           Anmeldung, Schutz vor fremden Webseiten
  analyze.py        Grundrisserkennung, rein rechnerisch, ohne KI
  assistant.py      KI-Vorschläge über die Claude API
  sample.py         erzeugt einen Test-Grundriss als PDF
  tests/
frontend/
  src/app/          Seiten: /, /login, /demo, /demo/dach, /project/[id], /project/[id]/3d
  src/components/   Editor (2D), Studio (3D-Arbeitsbereich), Flat (3D-Szene), Report (Mengen und Kosten),
                    RoofWindows und RoofPanels (Dachfenster)
  src/lib/
    plan.ts         Typen des Grundrisses, API-Aufrufe
    scene.ts        Grundriss → 3D-Bauteile, Kollision
    roof.ts         Dachflächen, Deckenteile, Höhen, Wohnfläche
    skylight.ts     Dachfenster: Katalog, Lage, Prüfung, Tageslicht
    zones.ts        Nutzungszonen vorschlagen, teilen, abgleichen
    sample.ts       erfundene Beispielwohnungen
    furniture.ts    Möbelkatalog, automatische Möblierung, Stile, Wandflächen
    light.ts        Sonnenstand, Qualitätsstufen
    design.ts       Wandfarben, Bodenmaterialien, Varianten und ihre Speicherung
    costs.ts        Mengen und Kosten aus Plan und Gestaltung
    proposal.ts     KI-Vorschlag → Gestaltung
    history.ts      Rückgängig / Wiederholen
  e2e/              Browsertests
setup.sh, db.sh     Installation, lokale Datenbank
compose.yaml, Caddyfile, */Dockerfile   Betrieb auf einem Server
```

## Datenfluss

1. PDF hochladen → `analyze.py` schlägt einen **Plan** vor (Wände, Öffnungen, Räume, Maßstab).
2. Der Benutzer korrigiert und bestätigt ihn im Editor.
   Die Analyse läuft als eigener Prozess mit Zeitlimit, damit eine fehlerhafte PDF den Server nicht blockiert.
3. `buildScene(plan)` rechnet den Plan in 3D-Bauteile um. Beispielwohnung und echte Projekte nehmen denselben Weg.
4. Die Gestaltung (**Design**) liegt getrennt vom Plan. Sie kann die Architektur nicht verändern. Vorgeschlagene Dachfenster kommen nur auf Bestätigung in den Plan.
   Ein Projekt hat bis zu 12 Varianten davon, zusammen gespeichert mit einer Revisionsnummer gegen Überschreiben.
5. Der KI-Assistent bekommt den Wunsch und die Raumliste, keine PDF und keinen Projektnamen. Er antwortet nur mit Werten aus dem Katalog der App, die App stellt die Möbel selbst auf.

## Koordinaten

| Raum | Einheit | Achsen |
|---|---|---|
| Plan | PDF-Punkte | x rechts, y unten, Ursprung oben links |
| 3D-Welt | Meter | x rechts, z = Plan-y, y nach oben, Ursprung in der Mitte der Wohnung |

Meter = Punkte × `m_per_pt`. Neu kalibrieren ändert nur diese eine Zahl.

## 3D-Szene

- Jede Wand wird an Öffnungen und an einmündenden Wänden geteilt. So grenzt jede Seite eines Stücks an genau einen Raum und lässt sich einzeln streichen. Schlüssel der Farbe: `Wand-ID:Raum-ID`.
- Kollision: Die Person ist ein Kreis mit 25 cm Radius und wird aus Wandrechtecken herausgeschoben. Bauteile ab 1,80 m Höhe (Türstürze) zählen nicht, ebenso offene Türblätter. Türen nach außen sind geschlossen.
- Dach: Jede Dachfläche ist eine schiefe Ebene. Die Deckenhöhe ist die kleinste aller Ebenen und der Raumhöhe, Gauben heben sie an. Jeder Raum wird entlang der Schnittlinien exakt in Teile mit je einer Ebene zerlegt, daraus entstehen Decke, Höhenzonen und Wohnfläche.
- Dachfenster schneiden echte Löcher in Decke und Dach. Vorschläge liegen in der Gestaltung, bestätigte im Plan, siehe [ROOF_WINDOW_ARCHITECTURE.md](ROOF_WINDOW_ARCHITECTURE.md).
- Nutzungszonen sind Teilflächen eines Raums. Die Bauteile lesen sie nie, deshalb können sie keine Wand und kein Hindernis werden.
- Im Orbit-Modus wird nur bei Änderungen gezeichnet, beim Begehen laufend.

## Entscheidungen

| Entscheidung | Grund |
|---|---|
| `pdfplumber` statt PyMuPDF | PyMuPDF steht unter AGPL, Version 2 läuft nicht auf Intel-Macs |
| Kein React Three Drei | Gebraucht wird nur OrbitControls, das liefert Three.js mit |
| Keine Physik-Engine (Rapier) | Ebene Wohnung, rund 20 Zeilen Kollision genügen. Neu bewerten bei Treppen |
| Kein Zustand, kein shadcn/ui | React-State und wenige CSS-Klassen reichen bisher |
| Node-Testrunner statt Vitest | in Node 22 enthalten, führt TypeScript direkt aus |
| Bodentexturen im Browser gezeichnet | keine Lizenzen, keine Downloads, dafür nur angenähert |
| Spots statt Punktlichter für Lampenschatten | Würfel-Schatten von Three.js zeigten auf dem Entwicklungsrechner fehlerhafte Muster |
| KI: ein Aufruf mit festem Antwortformat statt Agent | ein Wunsch braucht eine Antwort, das ist billiger und prüfbar |
| Dach als Liste von Ebenen statt Netzmodell | exakte Flächen ohne Näherung, rund 100 Zeilen. Grenze: keine Kehlen |
| Tageslicht als einfache Rechnung | vergleicht Varianten in Millisekunden, behauptet keine Messwerte |
| Plan-Schema nur ergänzt (Version 2) | alte Projekte öffnen sich ohne Umwandlung |
| Möblierung: feste Regeln, Bewertung nur zum Sortieren | Punkte dürfen nie eine versperrte Tür ausgleichen |
| Ein Passwort statt Benutzerkonten | ein Haushalt, keine fremden Benutzer. Das signierte Cookie braucht keine Tabelle |
| PDFium hinter einer Sperre | nicht threadsicher, paralleler Zugriff beendet den Serverprozess |
| `.nosync`-Ordner | iCloud Drive synchronisiert sonst Pakete und Datenbankdateien |
