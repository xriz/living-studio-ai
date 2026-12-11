# Umstieg auf Schema 2

**Nichts zu tun.** Alte Projekte öffnen sich ohne Umwandlung.

- Neu im Plan: `zones`, `roofs`, `roof_openings`, Raumhöhe und Beschriftungen je Raum, Unterkante bei Unterzügen. Neu in der Gestaltung: `ceilings`.
- Alle neuen Felder haben Standardwerte. Beim Lesen ergänzt das Backend sie (`SINCE_2` in `backend/app.py`), gespeichert wird erst, wenn der Benutzer speichert.
- Tabellen ändern sich nicht, Plan und Gestaltung liegen als JSON in der Datenbank.

## Umstellen

1. Datenbank sichern (Befehle im [README](README.md#im-internet-betreiben); lokal: `pg_dump -h 127.0.0.1 -p 5433 -U studio studio > sicherung.sql`).
2. Neuen Stand holen, Backend **und** Frontend neu starten.

## Zurück zum alten Stand

Das geht nur mit der Sicherung aus Schritt 1. Das alte Backend lehnt beim Speichern Pläne ab, die schon im neuen Format gespeichert wurden, weil es unbekannte Felder nicht annimmt.
Der alte Code liegt unter dem Git-Tag `baseline-vor-audit`.
