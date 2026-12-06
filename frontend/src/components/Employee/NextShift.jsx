import { format, isToday, isTomorrow } from 'date-fns';
import { de } from 'date-fns/locale';
import { fmtLocal, parseLocal } from '../../utils/dateUtils';

export default function NextShift({ shifts }) {
  if (!shifts || shifts.length === 0) return null;

  // Nächste anstehende Schicht finden (inkl. Prüfung ob heutige Schicht bereits beendet ist)
  const now = new Date();
  const today = fmtLocal(now);
  const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const upcoming = shifts
    .map((s) => ({ ...s, shift_date: String(s.shift_date).slice(0, 10) }))
    .filter((s) => {
      if (s.shift_date > today) return true;
      if (s.shift_date === today) return s.end_time.slice(0, 5) > nowHHMM;
      return false;
    })
    .sort((a, b) => a.shift_date.localeCompare(b.shift_date) || a.start_time.localeCompare(b.start_time))[0];

  if (!upcoming) {
    return (
      <div className="card" style={styles.card}>
        <p style={{ color: '#9ca3af', textAlign: 'center', padding: '18px 0', fontSize: 14 }}>
          Keine bevorstehenden Schichten mehr diese Woche.
        </p>
      </div>
    );
  }

  const date = parseLocal(upcoming.shift_date);
  const dayLabel = isToday(date)
    ? '🟢 Heute'
    : isTomorrow(date)
      ? '🟡 Morgen'
      : format(date, 'EEEE', { locale: de });

  return (
    <div className="card" style={styles.card}>
      <p style={styles.label}>Nächste Schicht</p>
      <div style={styles.dayRow}>
        <span style={styles.day}>{dayLabel}</span>
        <span style={styles.date}>{format(date, 'dd.MM.yyyy')}</span>
      </div>
      <div style={styles.time}>
        {upcoming.start_time.slice(0, 5)} – {upcoming.end_time.slice(0, 5)} Uhr
      </div>
      {upcoming.break_minutes > 0 && (
        <p style={styles.break}>Pause: {upcoming.break_minutes} Min.</p>
      )}
      {upcoming.notes && (
        <p style={styles.notes}>📝 {upcoming.notes}</p>
      )}
    </div>
  );
}

const styles = {
  card: { borderLeft: '4px solid #2563eb' },
  label: { fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#9ca3af', marginBottom: 10 },
  dayRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  day: { fontSize: 18, fontWeight: 700, color: '#1f2937' },
  date: { fontSize: 14, color: '#6b7280' },
  time: { fontSize: 32, fontWeight: 800, color: '#2563eb', marginBottom: 8 },
  break: { fontSize: 13, color: '#6b7280' },
  notes: { fontSize: 13, color: '#6b7280', marginTop: 6, background: '#f9fafb', padding: '6px 10px', borderRadius: 6 },
};
