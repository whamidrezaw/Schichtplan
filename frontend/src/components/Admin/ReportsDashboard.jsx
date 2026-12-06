import { useState, useEffect, useCallback } from 'react';
import { reportsAPI } from '../../services/api';
import { buildCsv } from '../../utils/csvUtils';
import LoadingSpinner from '../Shared/LoadingSpinner';

const DE_MONTHS = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];
const EMP_LABELS = { minijob: 'Minijob', teilzeit: 'Teilzeit', vollzeit: 'Vollzeit' };

export default function ReportsDashboard({ year, month }) {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await reportsAPI.getMonthly(year, month);
      setReport(data);
    } catch {
      setError('Bericht konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const exportCSV = () => {
    if (!report) return;
    const headers = [
      'Mitarbeiter',
      'Vertragstyp',
      'Wochenstunden',
      'Monat Soll (h)',
      'Monat Ist (h)',
      'Differenz (h)',
      'Stunden-Bank (h)',
      'Schichten',
      'Durchschnitt/Schicht (h)',
      'Urlaubs-/Abwesenheitstage',
      'Auslastung (%)',
    ];
    const rows = report.employees.map((e) => [
      e.name,
      EMP_LABELS[e.employment_type] || e.employment_type,
      e.weekly_hours,
      e.contract_month_hours,
      e.worked_hours,
      e.diff_hours,
      e.hour_balance,
      e.shift_count,
      e.avg_shift_hours,
      e.leave_days,
      `${e.utilization_pct}%`,
    ]);
    const csv = buildCsv(headers, rows, ';');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Schichtbericht_${year}_${String(month).padStart(2, '0')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <LoadingSpinner text="Bericht wird berechnet..." />;
  if (error) return <div className="alert alert-danger">{error}</div>;
  if (!report) return null;

  const { kpis, employees, daily } = report;
  const maxDayHours = Math.max(1, ...daily.map((d) => d.total_hours));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Kopfzeile mit Export & Drucken */}
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ fontSize: 17, fontWeight: 700, color: '#1e293b' }}>
            📊 Monatsbericht – {DE_MONTHS[month - 1]} {year}
          </h3>
          <p style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
            Übersicht aller geleisteten Stunden, Auslastung und Abwesenheiten
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-outline btn-sm" onClick={() => window.print()}>
            🖨️ Drucken
          </button>
          <button className="btn btn-primary btn-sm" onClick={exportCSV}>
            📥 CSV exportieren
          </button>
        </div>
      </div>

      {/* KPI-Karten */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
        {[
          { label: 'Gesamtstunden', value: `${kpis.totalHours}h`, sub: `Soll: ${kpis.totalContractHours}h`, color: '#2563eb' },
          { label: 'Geplante Schichten', value: kpis.totalShifts, sub: `${kpis.activeEmployees} aktive Mitarbeiter`, color: '#7c3aed' },
          { label: 'Auslastung', value: `${kpis.avgUtilization}%`, sub: `${kpis.overtimeEmployees} über Soll`, color: kpis.avgUtilization > 105 ? '#dc2626' : '#059669' },
          { label: 'Abwesenheitstage', value: kpis.approvedLeaveDays, sub: 'Genehmigte Tage im Monat', color: '#d97706' },
          { label: 'Offene Anträge', value: kpis.pendingTotal, sub: `${kpis.pendingLeaves} Urlaub · ${kpis.pendingSwaps} Tausch`, color: kpis.pendingTotal > 0 ? '#dc2626' : '#64748b' },
        ].map((k) => (
          <div key={k.label} className="card" style={{ padding: '14px 16px', borderTop: `3px solid ${k.color}` }}>
            <div style={{ fontSize: 12, color: '#64748b', fontWeight: 500 }}>{k.label}</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: '#1e293b', margin: '4px 0' }}>{k.value}</div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>{k.sub}</div>
          </div>
        ))}
      </div>

      {/* Tagesabdeckung Balkendiagramm */}
      <div className="card">
        <h4 style={{ fontSize: 14, fontWeight: 700, color: '#1e293b', marginBottom: 12 }}>
          📈 Tägliche Stundenverteilung ({DE_MONTHS[month - 1]} {year})
        </h4>
        <div style={{ overflowX: 'auto', paddingBottom: 4 }}>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 130, minWidth: daily.length * 22 }}>
            {daily.map((d) => {
              const pct = Math.round((d.total_hours / maxDayHours) * 100);
              const isSun = d.dow === 0;
              return (
                <div
                  key={d.date}
                  title={`${d.date}: ${d.total_hours}h (${d.shift_count} Schichten)`}
                  style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end' }}
                >
                  {d.total_hours > 0 && (
                    <span style={{ fontSize: 9, color: '#64748b', marginBottom: 2 }}>{d.total_hours}</span>
                  )}
                  <div
                    style={{
                      width: '100%',
                      maxWidth: 20,
                      height: `${Math.max(pct, d.total_hours > 0 ? 6 : 2)}%`,
                      background: isSun ? '#e2e8f0' : d.total_hours > 0 ? '#3b82f6' : '#f1f5f9',
                      borderRadius: '4px 4px 0 0',
                      transition: 'height 0.2s',
                    }}
                  />
                  <span style={{ fontSize: 10, color: isSun ? '#ef4444' : '#64748b', marginTop: 4, fontWeight: isSun ? 700 : 500 }}>
                    {d.day}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Mitarbeiter-Detailtabelle */}
      <div className="card" style={{ overflowX: 'auto' }}>
        <h4 style={{ fontSize: 14, fontWeight: 700, color: '#1e293b', marginBottom: 12 }}>
          👥 Auswertung pro Mitarbeiter
        </h4>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 680 }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0', textAlign: 'left' }}>
              <th style={T.th}>Mitarbeiter</th>
              <th style={T.th}>Typ</th>
              <th style={T.th}>Ist / Soll</th>
              <th style={T.th}>Differenz</th>
              <th style={T.th}>Schichten</th>
              <th style={T.th}>Abwesend</th>
              <th style={T.th}>Auslastung</th>
            </tr>
          </thead>
          <tbody>
            {employees.map((e) => (
              <tr key={e.user_id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                <td style={{ ...T.td, fontWeight: 600, color: '#1e293b' }}>{e.name}</td>
                <td style={T.td}>
                  <span className="badge badge-gray">{EMP_LABELS[e.employment_type] || e.employment_type}</span>
                </td>
                <td style={T.td}>
                  <strong>{e.worked_hours}h</strong> <span style={{ color: '#94a3b8' }}>/ {e.contract_month_hours}h</span>
                </td>
                <td style={T.td}>
                  <span className={`badge ${e.diff_hours >= 0 ? 'badge-green' : 'badge-red'}`}>
                    {e.diff_hours >= 0 ? '+' : ''}{e.diff_hours}h
                  </span>
                </td>
                <td style={T.td}>
                  {e.shift_count} <span style={{ color: '#94a3b8', fontSize: 11 }}>(Ø {e.avg_shift_hours}h)</span>
                </td>
                <td style={T.td}>
                  {e.leave_days > 0 ? <span className="badge badge-amber">{e.leave_days} Tage</span> : <span style={{ color: '#cbd5e1' }}>—</span>}
                </td>
                <td style={{ ...T.td, minWidth: 130 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ flex: 1, height: 8, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${Math.min(e.utilization_pct, 100)}%`,
                          height: '100%',
                          background: e.utilization_pct > 105 ? '#ef4444' : e.utilization_pct >= 80 ? '#10b981' : '#3b82f6',
                          borderRadius: 99,
                        }}
                      />
                    </div>
                    <span style={{ fontSize: 12, fontWeight: 600, minWidth: 36 }}>{e.utilization_pct}%</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const T = {
  th: { padding: '8px 10px', fontSize: 12, fontWeight: 700, color: '#475569' },
  td: { padding: '10px 10px', verticalAlign: 'middle' },
};
