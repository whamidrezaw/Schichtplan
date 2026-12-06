# Schichtplan — Dienstplan- und Einsatzplanungssystem

Webbasierte Anwendung zur Schichtplanung, Mitarbeiterverwaltung, Verfügbarkeitserfassung, Urlaubs- und Schichttauschverwaltung sowie Stundenauswertung nach deutschem Arbeitszeitgesetz (ArbZG). Neutral gestaltet für den flexiblen Einsatz in beliebigen Unternehmen und Teams.

## Funktionsumfang

- **Monatskalender für Administratoren:** Visuelle Einsatzplanung mit Hervorhebung der aktuellen Woche, mehreren Schichten pro Tag, Nachtschichten über Mitternacht, Feiertagen (NRW), Drag-&-Drop-Sortierung und Stundenkonto.
- **Arbeitszeitgesetz-Prüfung (ArbZG):** Automatische Prüfung von Pausen (§4), Höchstarbeitszeit (§3) und 11-Stunden-Ruhezeit (§5) mit protokollierter Ausnahmegenehmigung.
- **Verfügbarkeit & Abwesenheiten:** Mitarbeiter melden täglich ihre Verfügbarkeit (`Verfügbar`, `Eingeschränkt`, `Nicht verfügbar`), stellen Urlaubs-/Krankmeldungen und Schichttausch-Anfragen.
- **Kalender-Synchronisation (.ics):** Persönlicher, zurücksetzbarer Kalender-Abo-Link für Apple Kalender, Google Kalender und Outlook.
- **Statistik, CSV-Export & Änderungsprotokoll:** Monatsberichte mit Tagesabdeckung, sicherem CSV-Export für Excel, Druckansicht und vollständigem Änderungsprotokoll.
- **PWA & Benachrichtigungen:** Installierbar auf Smartphone und Desktop mit integriertem Benachrichtigungszentrum.

## Projektstruktur

```text
├── backend/                  # Node.js, Express, MySQL2/MariaDB, JWT
│   ├── config/               # Umgebungsvariablen und Datenbankverbindung
│   ├── controllers/          # Geschäftslogik der API-Endpunkte
│   ├── middleware/           # Authentifizierung, Rollenprüfung und Validierung
│   ├── models/               # Datenbankmodelle und automatische Migrationen
│   ├── routes/               # REST-Routen
│   ├── scripts/              # Hilfsskript zum Anlegen eines Administrators
│   ├── tests/                # Automatisierte Komponententests (node:test)
│   └── utils/                # Stundenberechnung, ArbZG-Prüfung, ICS-Export, Logging
└── frontend/                 # React 18, Vite, React Router, Axios
    ├── public/               # Web-App-Manifest, Service Worker und App-Icon
    └── src/                  # Komponenten, Seiten, Kontext, API-Client und Hilfsfunktionen
```

## 1. Backend einrichten

```bash
cd backend
cp .env.example .env
# Zugangsdaten für Datenbank und JWT_SECRET in .env eintragen
npm install
npm run create-admin
npm run dev
```

Tabellen und Spalten werden beim Serverstart automatisch erstellt und migriert.

## 2. Frontend einrichten

```bash
cd frontend
npm install
npm run dev
```

Für einen Produktions-Build (optional mit Unterpfad über `VITE_BASE_PATH` und eigenem Titel über `VITE_APP_NAME`):

```bash
cd frontend
npm run build
```

## 3. Tests ausführen

```bash
node --test backend/tests/backend.test.js
```

## API-Übersicht

| Methode | Pfad | Berechtigung | Beschreibung |
|---|---|---|---|
| `POST` | `/api/auth/login` | Öffentlich | Anmeldung und JWT-Ausgabe |
| `GET` | `/api/auth/me` | Angemeldet | Aktuelle Benutzerdaten abrufen |
| `GET/POST` | `/api/users` | Admin | Mitarbeiter auflisten und anlegen |
| `PUT` | `/api/users/sort-order` | Admin | Anzeigereihenfolge speichern |
| `PUT/DELETE` | `/api/users/:id` | Admin | Mitarbeiter bearbeiten oder löschen |
| `PUT` | `/api/users/:id/balance` | Admin | Stundenkonto anpassen |
| `PUT` | `/api/users/:id/password` | Admin / Selbst | Passwort ändern |
| `GET` | `/api/shifts?week=JJJJ-MM-TT` | Angemeldet | Wochenplan abrufen |
| `GET` | `/api/shifts/month?year=JJJJ&month=M` | Angemeldet | Monatsplan abrufen |
| `POST/PUT/DELETE` | `/api/shifts` | Admin | Schichten anlegen, bearbeiten, löschen |
| `POST` | `/api/shifts/copy-week` | Admin | Vorwoche kopieren (überspringt Konflikte/Urlaub) |
| `POST` | `/api/shifts/notify` | Admin | Mitarbeiter über den Dienstplan benachrichtigen |
| `GET/POST/PUT/DELETE` | `/api/leaves` | Angemeldet / Admin | Urlaubs- und Krankmeldungen verwalten |
| `GET/POST/PUT/DELETE` | `/api/swaps` | Angemeldet / Admin | Schichttausch-Anfragen verwalten |
| `GET/PUT/DELETE` | `/api/availability` | Angemeldet | Tägliche Mitarbeiter-Verfügbarkeit verwalten |
| `GET/PUT` | `/api/notifications` | Angemeldet | Benachrichtigungen lesen und abhaken |
| `GET/POST` | `/api/calendar/token` | Angemeldet | Privaten Kalender-Token abrufen oder zurücksetzen |
| `GET` | `/api/calendar/feed/:token.ics` | Token | Persönlicher iCal-Kalender-Feed |
| `GET` | `/api/audit` | Admin | Änderungsprotokoll abrufen |
| `GET` | `/api/reports/monthly` | Admin | Monatsstatistik und Auslastungsbericht |
