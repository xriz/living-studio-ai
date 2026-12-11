# Sicherheitsprüfung

Stand 11.12.2026. Durchsicht des Quelltexts und automatische Tests, kein Angriffstest durch Dritte.

## Vorhanden

| Thema | Schutz |
|---|---|
| Vertrauliche Pläne | bleiben auf dem eigenen Server. Nur der KI-Assistent sendet etwas, und zwar Wunsch und Raumliste ohne PDF und Projektnamen |
| Hochgeladene PDF | Größe, Seitenzahl und Dateianfang geprüft, Verarbeitung in eigenem Prozess mit Zeitlimit, im Docker-Betrieb mit Speichergrenze |
| Eingaben | alle Felder mit Typ und Grenzen geprüft, unbekannte Felder abgelehnt. Das gilt auch für Zonen, Dächer und `/api/union` |
| Datenbank | nur über SQLAlchemy, kein selbst gebautes SQL |
| Fremde Webseiten | Prüfung von Herkunft und Hostname (CSRF, DNS-Rebinding) |
| Anmeldung | signiertes Cookie, Sperre nach 10 Fehlversuchen, ohne Passwort kein Start für eine öffentliche Domain |
| Gleichzeitiges Bearbeiten | Revisionsnummer verhindert Überschreiben |

Neue Datenübertragungen nach außen: keine. Neue Pakete: keine. `npm audit`: 0 bekannte Lücken. In der Git-Historie wurden keine Schlüssel gefunden.

## Offen, vor einem öffentlichen Angebot

1. Getrennte Benutzerkonten. Heute sieht jeder Angemeldete alle Projekte.
2. Abmelden macht das Cookie nicht ungültig, ein gestohlenes gilt bis zu 30 Tage. Abhilfe: neues Passwort.
3. Fehlversuche werden je Prozess gezählt.
4. `pip-audit` nachholen, es lief auf dem Entwicklungsrechner nicht durch.
5. Docker, Sicherung und Wiederherstellung auf einem Server testen.
6. Datenschutzerklärung und Auftragsverarbeitung, falls fremde Pläne verarbeitet werden oder die KI genutzt wird.
