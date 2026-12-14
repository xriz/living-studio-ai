# Living Studio

Macht aus einem PDF-Grundriss ein geprüftes, maßstäbliches und begehbares 3D-Modell.
Unterstützt offene Wohnbereiche, Dachgeschosse mit Schrägen und das Planen von Dachfenstern mit Tageslichtvergleich.

- Stand: [ROADMAP.md](ROADMAP.md), [TASKS.md](TASKS.md), [CHANGELOG.md](CHANGELOG.md), [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)
- Aufbau: [ARCHITECTURE.md](ARCHITECTURE.md), [SPECIFICATION.md](SPECIFICATION.md), [MIGRATION_GUIDE.md](MIGRATION_GUIDE.md)
- Dachfenster: [Aufbau](ROOF_WINDOW_ARCHITECTURE.md), [Katalog](ROOF_WINDOW_CATALOG.md), [Tageslicht](DAYLIGHT_ENGINE.md), [Testbericht](ROOF_WINDOW_TEST_REPORT.md)
- Prüfung: [AUDIT_REPORT.md](AUDIT_REPORT.md), [TEST_REPORT.md](TEST_REPORT.md), [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md), [SECURITY_REVIEW.md](SECURITY_REVIEW.md), [ASSET_LICENSES.md](ASSET_LICENSES.md)

## Installieren

Voraussetzungen: Node 22, [uv](https://docs.astral.sh/uv/), PostgreSQL und Tesseract.
Für deutsche Scans zusätzlich das Tesseract-Sprachpaket `deu` (macOS: `brew install tesseract-lang`).

```sh
./setup.sh
```

Nach neuen Paketen wieder `./setup.sh` starten statt `npm install`. Sonst landen die Pakete in iCloud Drive, falls das Projekt dort liegt.

## Starten

```sh
./db.sh start                                        # Datenbank
cd backend && uv run uvicorn app:app --port 8000     # Terminal 1
cd frontend && npm run dev                           # Terminal 2
```

Danach http://127.0.0.1:3000 öffnen. Die Beispiele unter http://127.0.0.1:3000/demo und http://127.0.0.1:3000/demo/dach brauchen weder Datenbank noch Backend.
Einen Beispielgrundriss als PDF erzeugt `cd backend && uv run python sample.py beispiel.pdf`.

## KI-Assistent einrichten

Der Assistent nutzt die Claude API. Jede Anfrage kostet Geld und wird über ein Konto der
[Claude Console](https://platform.claude.com) abgerechnet, unabhängig von einem claude.ai-Abo.

```sh
brew install anthropics/tap/ant
ant auth login                   # oder die Umgebungsvariable ANTHROPIC_API_KEY setzen
```

Danach das Backend neu starten. Schlüssel nie ins Repository legen.
Gesendet werden der Wunsch und die Raumliste (Namen, Flächen, Farben, Möbel, Zahl der Dachfenster).
Lehnt das Modell einen Wunsch aus Sicherheitsgründen ab, versucht es die API einmal mit einem Ersatzmodell.

## Im Internet betreiben

Voraussetzungen: ein Linux-Server mit Docker und mindestens 4 GB Speicher, offene Ports 80 und 443 und eine Domain, die auf ihn zeigt.

```sh
cp .env.example .env && chmod 600 .env               # ausfüllen, Passwörter: openssl rand -hex 24
docker compose up -d --build
```

Danach ist die App unter `https://<Domain>` mit dem `PASSWORD` aus der `.env` erreichbar. Das HTTPS-Zertifikat holt Caddy selbst.
Eine Anmeldung gilt 30 Tage. Ein neues `PASSWORD` und `docker compose up -d` melden alle Geräte ab.

Aktualisieren: neuen Stand holen, dann wieder `docker compose up -d --build`. Fehler zeigt `docker compose logs`.

Sichern, am besten täglich und auf einen anderen Rechner:

```sh
docker compose exec -T db pg_dump -U studio --clean --if-exists studio > datenbank.sql
docker compose exec -T backend tar cf - -C /data . > dateien.tar
```

Wiederherstellen:

```sh
docker compose exec -T db psql -U studio studio < datenbank.sql
docker compose exec -T backend tar xf - -C /data < dateien.tar
```

`docker compose down -v` löscht alle Daten.

## Tests

```sh
cd backend && uv run pytest
cd frontend && npm run lint && npm test
cd frontend && npm run e2e                           # braucht Google Chrome und die Datenbank, vorher `npm run dev` beenden
```

## Einstellungen

| Variable | Standard | Wofür |
|---|---|---|
| `DATABASE_URL` | lokale Datenbank auf Port 5433 | PostgreSQL |
| `DATA_DIR` | `.data/files` | hochgeladene PDFs |
| `ALLOWED_HOSTS` | `127.0.0.1,localhost` | erlaubte Hostnamen |
| `PASSWORD` | keins, also ohne Anmeldung | Passwort der App, mindestens 16 Zeichen |
| `ANTHROPIC_API_KEY` | keiner | KI-Assistent, wenn nicht mit `ant` angemeldet |
| `API_URL` | `http://127.0.0.1:8000` | Backend-Adresse für das Frontend |

## Dachfenster planen

1. Im Editor die Dachschräge einzeichnen. Hat das PDF Dachfenster, lassen sie sich mit „Gefundene Dachfenster einsetzen“ übernehmen.
2. In 3D unter „Dachfenster“ ein Fenster hinzufügen und auf die Schräge klicken, oder „Vorschlag machen“.
3. Fenster anklicken: Bauart, Größe, Material, Öffnung und Sonnenschutz einstellen. Unter „Tageslicht“ die Wirkung ansehen.
4. Neue Fenster sind Vorschläge der Variante. Erst „Vorschläge in den Grundriss übernehmen“ ändert den Grundriss.

## Grenzen

- Ein gemeinsames Passwort, keine getrennten Benutzerkonten: Wer angemeldet ist, sieht und ändert alle Projekte.
- Nur mit Docker wie oben beschrieben öffentlich betreiben. Ohne `PASSWORD` gibt es keine Anmeldung, dann startet das Backend nur für den eigenen Rechner.
- Die Erkennung ist ein Vorschlag. Runde Wände im Editor zeichnen, offene Bereiche dort trennen.
- Der Maßstab kommt aus einer Angabe wie `1:100`, aus Maßketten, Raumflächen oder einer Referenzstrecke.
- Dachschrägen, Heizkörper, Schächte, Anschlüsse, Treppen und Stützen werden von Hand ergänzt.
- Alle weiteren: [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)
