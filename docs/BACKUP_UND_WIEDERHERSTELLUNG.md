# Schichtplan — Datensicherung & Wiederherstellung (MariaDB)

Praktischer Leitfaden für automatische Backups und die sichere Wiederherstellung einer MariaDB-Datenbank (`.sql.gz`).

---

## 1. Betriebsprüfung & Protokolle

```bash
# Status des Anwendungsdienstes und des Datenbank-Containers prüfen
sudo systemctl status schichtplan.service --no-pager
sudo docker ps --filter "name=schichtplan-db"

# Aktuelle strukturierte JSON-Logs ansehen
sudo journalctl -u schichtplan.service -n 50 --no-pager

# Health-Endpunkt prüfen
curl -s http://127.0.0.1:5050/api/health
```

---

## 2. Manuelle Datensicherung erstellen

```bash
set -a
source /pfad/zu/schichtplan/backend/.env
set +a

BACKUP_DIR="/var/backups/schichtplan"
mkdir -p "$BACKUP_DIR"
OUT="${BACKUP_DIR}/backup_$(date +%Y%m%d_%H%M%S).sql.gz"

sudo docker exec schichtplan-db mariadb-dump \
  -u"${DB_USER}" -p"${DB_PASSWORD}" \
  --single-transaction --routines --triggers "${DB_NAME}" \
  | gzip > "$OUT"

chmod 600 "$OUT"
ls -lh "$OUT"
```

Empfehlung für automatische tägliche Sicherung per `crontab -e` (z. B. täglich um 03:15 Uhr, 14 Tage Aufbewahrung):

```cron
15 3 * * * /pfad/zu/backup_db.sh >/dev/null 2>&1
```

---

## 3. Schritt-für-Schritt-Wiederherstellung (`.sql.gz`)

### Schritt 1 — Sicherungsdatei auswählen und Integrität prüfen

```bash
ls -lht /var/backups/schichtplan/
BACKUP_FILE="/var/backups/schichtplan/DATEINAME.sql.gz"

gzip -t "$BACKUP_FILE" && echo "ARCHIV IN ORDNUNG"
```

### Schritt 2 — Sicherheitskopie des aktuellen Zustands anlegen

```bash
set -a
source /pfad/zu/schichtplan/backend/.env
set +a

SAFETY_FILE="/var/backups/schichtplan/vor_wiederherstellung_$(date +%Y%m%d_%H%M%S).sql.gz"
sudo docker exec schichtplan-db mariadb-dump \
  -u"${DB_USER}" -p"${DB_PASSWORD}" \
  --single-transaction --routines --triggers "${DB_NAME}" \
  | gzip > "$SAFETY_FILE"
chmod 600 "$SAFETY_FILE"
```

### Schritt 3 — Anwendungsdienst stoppen

```bash
sudo systemctl stop schichtplan.service
```

### Schritt 4 — Sicherung einspielen

```bash
set -a
source /pfad/zu/schichtplan/backend/.env
set +a

gunzip < "$BACKUP_FILE" | sudo docker exec -i schichtplan-db \
  mariadb -u"${DB_USER}" -p"${DB_PASSWORD}" "${DB_NAME}"
```

### Schritt 5 — Dienst neu starten und Datenbestand prüfen

```bash
sudo systemctl start schichtplan.service
sleep 2
sudo systemctl is-active schichtplan.service
curl -s http://127.0.0.1:5050/api/health
```

---

## 4. Notfall-Passwortrücksetzung für Administratoren

```bash
cd /pfad/zu/schichtplan/backend
node scripts/createAdmin.js "Administrator" "admin" "NeuesSicheresPasswort123!"
```
