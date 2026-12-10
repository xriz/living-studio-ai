# Living Studio

Macht aus einem PDF-Grundriss ein geprüftes, maßstäbliches und begehbares 3D-Modell.
Stand und Pläne: [ROADMAP.md](ROADMAP.md), [TASKS.md](TASKS.md). Aufbau: [ARCHITECTURE.md](ARCHITECTURE.md).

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

Danach http://127.0.0.1:3000 öffnen. Die Beispielwohnung unter http://127.0.0.1:3000/demo braucht weder Datenbank noch Backend.
Einen Beispielgrundriss als PDF erzeugt `cd backend && uv run python sample.py beispiel.pdf`.

## Tests

```sh
cd backend && uv run pytest
cd frontend && npm run lint && npm test
cd frontend && npm run e2e                           # braucht Google Chrome und die Datenbank
```

## Einstellungen

| Variable | Standard | Wofür |
|---|---|---|
| `DATABASE_URL` | lokale Datenbank auf Port 5433 | PostgreSQL |
| `DATA_DIR` | `.data/files` | hochgeladene PDFs |
| `ALLOWED_HOSTS` | `127.0.0.1,localhost` | erlaubte Hostnamen des Backends |
| `API_URL` | `http://127.0.0.1:8000` | Backend-Adresse für das Frontend |

## Grenzen

- **Nicht öffentlich betreiben.** Es gibt noch keine Anmeldung, beide Server hören nur auf 127.0.0.1.
- Erkannt werden waagerechte und senkrechte Wände. Schräge und runde Wände im Editor zeichnen.
- Wandstücke unter etwa 55 cm können fehlen.
- Maßketten werden nicht gelesen. Der Maßstab kommt aus einer Angabe wie `1:100`, aus Raumflächen oder einer Referenzstrecke.
- Heizkörper, Schächte, Anschlüsse, Treppen und Stützen werden von Hand ergänzt.
