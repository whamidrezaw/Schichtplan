# Schichtplan — Systemarchitektur

Übersicht über Architektur, Datenbankschema, API-Schnittstellen und Sicherheitsmechanismen.

---

## 1. Systemübersicht

```mermaid
flowchart LR
  Client["Mobil-PWA / Desktop-Browser\n(React 18 + Vite 5)"] -->|HTTPS| Proxy["Reverse Proxy (Nginx)\nHTTPS & Sicherheitsheader"]
  Proxy -->|Statische Dateien| Static["frontend/dist/"]
  Proxy -->|/api/*| API["Express-4-API\n(Node.js)"]
  API -->|mysql2-Pool| DB[("MariaDB / MySQL\nRelationale Datenbank")]
  Cron["Täglicher Cronjob\nDatenbanksicherung"] -->|mariadb-dump| Backups["Gesicherte Archive\n(.sql.gz)"]
```

---

## 2. Datenbankschema (7 Tabellen — automatische Initialisierung & Migration)

| Tabelle | Zweck | Wichtige Indizes / Einschränkungen |
|---|---|---|
| `users` | Mitarbeiter & Administratoren (`minijob`, `teilzeit`, `vollzeit`, `weekly_hours`, `hour_balance`, `sort_order`, `calendar_token`) | `UNIQUE(username)`, `UNIQUE(calendar_token)` |
| `shifts` | Tages- und Nachtschichten (`shift_date`, `start_time`, `end_time`, `break_minutes`, `notes`) | `FK(user_id) CASCADE`, `INDEX(user_id, shift_date)` |
| `leave_requests` | Urlaub, Krankheit, Sonderurlaub inkl. Genehmigungsstatus | `FK(user_id) CASCADE`, `INDEX(start_date, end_date)` |
| `shift_swaps` | Schichttausch-Anfragen inkl. atomarer Übergabe per Transaktion | `FK(shift_id) CASCADE`, `INDEX(status)` |
| `notifications` | In-App-Benachrichtigungszentrale (`shift`, `leave`, `swap`, `info`, `is_read`) | `FK(user_id) CASCADE`, `INDEX(user_id, is_read, created_at)` |
| `audit_logs` | Nachvollziehbares Änderungsprotokoll (Schichten, Tausche, Urlaube, ArbZG-Ausnahmen) | `INDEX(created_at)`, `INDEX(entity_type, entity_id)` |
| `availabilities` | Tagesgenaue Mitarbeiter-Verfügbarkeit (`available`, `limited` inkl. Zeitfenster, `unavailable`) | `UNIQUE(user_id, avail_date)`, `FK(user_id) CASCADE` |

---

## 3. API-Endpunkte (`/api/*`)

| Präfix | Zugriff | Kernfunktionen |
|---|---|---|
| `/api/auth` | Öffentlich / Authentifiziert | `POST /login` (Rate-Limited), `GET /me` |
| `/api/users` | Admin (Eigenes Passwort: alle) | Benutzerverwaltung, `PUT /sort-order` (Transaktion), `PUT /:id/balance`, `PUT /:id/password` |
| `/api/shifts` | Authentifiziert / Admin | Wochen- & Monatsansichten, Überlappungsprüfung inkl. Nachtschichten, ArbZG-Prüfung + Ausnahme, `POST /copy-week`, `POST /notify` |
| `/api/leaves` | Authentifiziert / Admin | Abwesenheitsanträge stellen, genehmigen, ablehnen, Monatsübersicht |
| `/api/swaps` | Authentifiziert / Admin | Schichttausch beantragen, Kollegenliste, atomare Genehmigung mit Urlaubs- & Konfliktprüfung |
| `/api/availability` | Authentifiziert | Monatliche Verfügbarkeit pflegen und im Admin-Kalender anzeigen |
| `/api/notifications` | Authentifiziert | Benachrichtigungen abrufen, einzeln oder alle als gelesen markieren |
| `/api/audit` | Admin | Änderungsprotokoll einsehen und nach ArbZG-Ausnahmen filtern |
| `/api/calendar` | Authentifiziert / Token | Persönlichen 48-stelligen Hex-Token abrufen/erneuern, öffentlicher RFC-5545-`.ics`-Kalenderfeed |
| `/api/reports` | Admin | Monatsauswertungen, Tagesabdeckung, Mitarbeiterstatistik, sicherer CSV-Export |

---

## 4. Sicherheits- und Compliance-Mechanismen

- **Eingabeprüfung & SQL-Sicherheit:** `express-validator` auf allen schreibenden Endpunkten, parametrisierte SQL-Abfragen (`mysql2`), CSV-Formelschutz (`csvUtils.js`), HTML-Escaping bei Benachrichtigungen.
- **Arbeitszeitgesetz (ArbZG):** Automatische Prüfung auf Höchstarbeitszeit (§ 3, max. 10 Std.), Pflichtpausen (§ 4, 30/45 Min.) und Mindestruhezeit (§ 5, 11 Std.). Bei Überschreitung wird eine klare Warnung angezeigt; eine bewusste Freigabe durch den Administrator wird im Änderungsprotokoll (`audit_logs`) festgehalten.
- **Datenintegrität:** ACID-Transaktionen bei Schichttausch-Genehmigungen und Reihenfolge-Änderungen; geordnetes Herunterfahren bei `SIGTERM`/`SIGINT`.
