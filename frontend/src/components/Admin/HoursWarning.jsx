export default function HoursWarning({ summary }) {
  const exceeded = summary.filter(s => s.exceeded);
  if (exceeded.length === 0) return null;

  return (
    <div className="alert alert-warn" style={{ marginBottom: 16 }}>
      <strong>⚠️ Stundenüberschreitung ({exceeded.length} Mitarbeiter):</strong>
      <ul style={{ marginTop: 6, paddingLeft: 18 }}>
        {exceeded.map(s => (
          <li key={s.user_id} style={{ fontSize: 13, marginTop: 2 }}>
            <strong>{s.name}</strong>: {s.worked_hours}h eingetragen, Vertrag: {s.contract_hours}h
            &nbsp;<span style={{ color: '#dc2626' }}>(+{(s.worked_hours - s.contract_hours).toFixed(1)}h)</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
