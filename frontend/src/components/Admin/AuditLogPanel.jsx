import { useState, useEffect, useCallback } from 'react';
import { auditAPI } from '../../services/api';
import LoadingSpinner from '../Shared/LoadingSpinner';

const ACTION_META = {
  SHIFT_CREATED:  { label: 'Schicht erstellt', badge: 'badge-green' },
  SHIFT_UPDATED:  { label: 'Schicht bearbeitet', badge: 'badge-blue' },
  SHIFT_DELETED:  { label: 'Schicht gelöscht', badge: 'badge-red' },
  SWAP_APPROVED:  { label: 'Tausch genehmigt', badge: 'badge-green' },
  SWAP_REJECTED:  { label: 'Tausch abgelehnt', badge: 'badge-red' },
  SWAP_DELETED:   { label: 'Tausch gelöscht', badge: 'badge-red' },
  LEAVE_APPROVED: { label: 'Urlaub genehmigt', badge: 'badge-green' },
  LEAVE_REJECTED: { label: 'Urlaub abgelehnt', badge: 'badge-red' },
  LEAVE_DELETED:  { label: 'Urlaub gelöscht', badge: 'badge-red' },
  WEEK_COPIED:    { label: 'Woche kopiert', badge: 'badge-blue' },
};

const formatDetails = (d) => {
  if (!d) return '';
  if (typeof d === 'string') return d;
  const parts = [];
  if (d.employee) parts.push(`Mitarbeiter: ${d.employee}`);
  if (d.shift_date) parts.push(`Datum: ${d.shift_date}`);
  if (d.time) parts.push(`Zeit: ${d.time}`);
  if (d.before && d.after) parts.push(`${d.before} → ${d.after}`);
  if (d.copied !== undefined) parts.push(`Kopiert: ${d.copied}, Übersprungen: ${(d.skippedOverlap || 0) + (d.skippedLeave || 0)}`);
  if (d.override_reason) parts.push(`Grund: "${d.override_reason}"`);
  if (d.comment) parts.push(`Kommentar: "${d.comment}"`);
  return parts.join(' · ') || JSON.stringify(d);
};

export default function AuditLogPanel() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [onlyOverrides, setOnlyOverrides] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await auditAPI.getRecent(150);
      setLogs(data || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const visible = onlyOverrides ? logs.filter((l) => l.is_override) : logs;

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div>
          <h3 style={{ fontSize: 16, fontWeight: 700, color: '#1e293b' }}>📜 Änderungsprotokoll</h3>
          <p style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
            Vollständige Nachverfolgung von Schichten, Tauschen, Urlauben &amp; ArbZG-Ausnahmen
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className={`btn btn-sm ${onlyOverrides ? 'btn-danger' : 'btn-outline'}`}
            onClick={() => setOnlyOverrides((v) => !v)}
          >
            ⚠️ Nur ArbZG-Ausnahmen
          </button>
          <button className="btn btn-outline btn-sm" onClick={loadLogs}>
            🔄 Aktualisieren
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : visible.length === 0 ? (
        <p style={{ color: '#94a3b8', textAlign: 'center', padding: '28px 0', fontSize: 13 }}>
          Keine Einträge vorhanden.
        </p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {visible.map((log) => {
            const meta = ACTION_META[log.action] || { label: log.action, badge: 'badge-gray' };
            return (
              <div
                key={log.id}
                style={{
                  border: `1px solid ${log.is_override ? '#fcd34d' : '#e2e8f0'}`,
                  background: log.is_override ? '#fffbeb' : '#f8fafc',
                  borderRadius: 10,
                  padding: '10px 14px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className={`badge ${meta.badge}`}>{meta.label}</span>
                    {Boolean(log.is_override) && (
                      <span className="badge badge-amber">⚠️ ArbZG-Ausnahme</span>
                    )}
                    <span style={{ fontSize: 12, fontWeight: 600, color: '#334155' }}>
                      von @{log.actor_name}
                    </span>
                  </div>
                  <span style={{ fontSize: 11, color: '#94a3b8' }}>
                    {String(log.created_at).slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
                <div style={{ fontSize: 12.5, color: '#475569', marginTop: 5 }}>
                  {formatDetails(log.details)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
