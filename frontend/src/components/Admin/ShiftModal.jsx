import { useState, useEffect } from 'react';

const DE_DOW = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const normD = (v) => (v ? String(v).slice(0, 10) : '');

export const MODAL_OVERLAY_STYLES = {
  overlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(15,23,42,0.55)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
    padding: 16,
    backdropFilter: 'blur(2px)',
  },
  box: {
    background: '#fff',
    borderRadius: 14,
    padding: 22,
    width: '100%',
    maxWidth: 380,
    boxShadow: '0 20px 60px rgba(0,0,0,0.2)',
  },
  head: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  close: {
    background: 'none',
    border: 'none',
    fontSize: 20,
    cursor: 'pointer',
    color: '#9ca3af',
    lineHeight: 1,
    padding: 2,
  },
};

export function DeleteShiftModal({ shift, userName, onConfirm, onCancel }) {
  const d = new Date(normD(shift.shift_date) + 'T12:00:00');
  const dateStr = `${DE_DOW[d.getDay()]}, ${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
  return (
    <div style={MODAL_OVERLAY_STYLES.overlay} onClick={onCancel}>
      <div style={{ ...MODAL_OVERLAY_STYLES.box, maxWidth: 360 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ fontSize: 24, textAlign: 'center', marginBottom: 8 }}>🗑️</div>
        <h3 style={{ textAlign: 'center', marginBottom: 16, fontSize: 16, fontWeight: 700, color: '#1e293b' }}>
          Schicht löschen?
        </h3>
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 10, padding: '12px 16px', marginBottom: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 12px', fontSize: 13 }}>
            <span style={{ color: '#94a3b8', fontWeight: 500 }}>Mitarbeiter</span>
            <span style={{ fontWeight: 700, color: '#1e293b' }}>{userName}</span>
            <span style={{ color: '#94a3b8', fontWeight: 500 }}>Datum</span>
            <span style={{ fontWeight: 600, color: '#1e293b' }}>{dateStr}</span>
            <span style={{ color: '#94a3b8', fontWeight: 500 }}>Uhrzeit</span>
            <span style={{ fontWeight: 600, color: '#dc2626' }}>
              {shift.start_time.slice(0, 5)} – {shift.end_time.slice(0, 5)} Uhr
            </span>
            {shift.notes && (
              <>
                <span style={{ color: '#94a3b8', fontWeight: 500 }}>Notiz</span>
                <span style={{ color: '#4b5563' }}>"{shift.notes}"</span>
              </>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn btn-outline" style={{ flex: 1 }} onClick={onCancel}>
            Abbrechen
          </button>
          <button className="btn btn-danger" style={{ flex: 1 }} onClick={onConfirm}>
            Ja, löschen
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ShiftModal({ userId, userName, date, existing, availability = null, onSave, onRequestDelete, onAddAnother, onClose }) {
  const [st, setSt] = useState(existing?.start_time?.slice(0, 5) || '06:00');
  const [et, setEt] = useState(existing?.end_time?.slice(0, 5) || '14:00');
  const [br, setBr] = useState(String(existing?.break_minutes || 0));
  const [no, setNo] = useState(existing?.notes || '');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [arbzgViolations, setArbzgViolations] = useState(null);
  const [overrideReason, setOverrideReason] = useState('');

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fmtDate = (s) => {
    const d = new Date(s + 'T12:00:00');
    return `${DE_DOW[d.getDay()]}, ${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`;
  };

  const isOvernight = st && et && et < st;

  const save = async (allowOverride = false) => {
    if (st === et) {
      setErr('Beginn und Ende dürfen nicht identisch sein.');
      return;
    }
    setErr('');
    if (!allowOverride) setArbzgViolations(null);
    setLoading(true);
    try {
      const r = await onSave({
        start_time: st + ':00',
        end_time: et + ':00',
        break_minutes: parseInt(br, 10) || 0,
        notes: no,
        arbzg_override: allowOverride,
        override_reason: overrideReason.trim(),
      });
      if (r?.arbzgViolations) {
        setArbzgViolations(r.arbzgViolations);
      } else if (r?.error) {
        setErr(r.error);
      } else {
        onClose();
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={MODAL_OVERLAY_STYLES.overlay} onClick={onClose} role="dialog" aria-modal="true" aria-label="Schicht bearbeiten">
      <div style={MODAL_OVERLAY_STYLES.box} onClick={(e) => e.stopPropagation()}>
        <div style={MODAL_OVERLAY_STYLES.head}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, color: '#1f2937' }}>{userName}</div>
            <div style={{ fontSize: 13, color: '#6b7280', marginTop: 2 }}>{fmtDate(date)}</div>
          </div>
          <button style={MODAL_OVERLAY_STYLES.close} onClick={onClose}>
            ✕
          </button>
        </div>
        {availability && (
          <div
            className={`alert ${availability.status === 'unavailable' ? 'alert-danger' : availability.status === 'limited' ? 'alert-warn' : 'alert-success'}`}
            style={{ marginBottom: 10, fontSize: 12.5, padding: '8px 12px' }}
          >
            {availability.status === 'unavailable' && (
              <>
                <strong>🔴 Hinweis (Nicht verfügbar):</strong> {userName} hat sich für diesen Tag als <em>nicht verfügbar</em> gemeldet
                {availability.note ? ` („${availability.note}“)` : ''}. Du kannst trotzdem speichern.
              </>
            )}
            {availability.status === 'limited' && (
              <>
                <strong>🟡 Eingeschränkt verfügbar:</strong>{' '}
                {availability.start_time && availability.end_time
                  ? `${availability.start_time.slice(0, 5)}–${availability.end_time.slice(0, 5)} Uhr`
                  : 'Zeitraum nicht angegeben'}
                {availability.note ? ` · „${availability.note}“` : ''}
              </>
            )}
            {availability.status === 'available' && (
              <>
                <strong>🟢 Verfügbar:</strong> {userName} hat sich für diesen Tag als verfügbar gemeldet
                {availability.note ? ` · „${availability.note}“` : ''}.
              </>
            )}
          </div>
        )}
        {err && (
          <div className="alert alert-danger" style={{ marginBottom: 10, fontSize: 13 }}>
            {err}
          </div>
        )}
        {arbzgViolations && (
          <div className="alert alert-warn" style={{ marginBottom: 12, fontSize: 12.5 }}>
            <div style={{ fontWeight: 700, marginBottom: 6 }}>⚖️ Arbeitszeitgesetz (ArbZG) Hinweis:</div>
            <ul style={{ paddingLeft: 18, marginBottom: 8 }}>
              {arbzgViolations.map((v, i) => (
                <li key={i} style={{ marginBottom: 3 }}>{v.message}</li>
              ))}
            </ul>
            <input
              className="form-input"
              style={{ padding: '6px 10px', fontSize: 12, minHeight: 32, marginBottom: 8 }}
              placeholder="Begründung für Ausnahme (optional)..."
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              maxLength={200}
            />
            <button
              type="button"
              className="btn btn-danger btn-sm"
              style={{ width: '100%' }}
              disabled={loading}
              onClick={() => save(true)}
            >
              ⚠️ Trotzdem speichern (ArbZG-Ausnahme protokollieren)
            </button>
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Beginn ⏰</label>
            <input
              className="form-input"
              type="time"
              value={st}
              step="1800"
              onChange={(e) => setSt(e.target.value)}
              style={{ fontSize: 16, fontWeight: 600 }}
            />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Ende ⏰</label>
            <input
              className="form-input"
              type="time"
              value={et}
              step="1800"
              onChange={(e) => setEt(e.target.value)}
              style={{ fontSize: 16, fontWeight: 600 }}
            />
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10, marginBottom: 10 }}>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Pause (Min.)</label>
            <input
              className="form-input"
              type="number"
              min="0"
              max="120"
              step="5"
              value={br}
              onChange={(e) => setBr(e.target.value)}
            />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Notiz (wird im Kalender angezeigt)</label>
            <input
              className="form-input"
              type="text"
              value={no}
              onChange={(e) => setNo(e.target.value)}
              maxLength={40}
              placeholder="z.B. Kasse, Lager..."
            />
          </div>
        </div>
        {isOvernight && (
          <div className="badge badge-blue" style={{ marginBottom: 10 }}>
            🌙 Nachtschicht (endet am Folgetag um {et} Uhr)
          </div>
        )}
        {st && et && st < et && (
          <div style={{ background: '#f0f9ff', borderRadius: 8, padding: '7px 12px', marginBottom: 12 }}>
            <div style={{ position: 'relative', height: 10, background: '#dbeafe', borderRadius: 6, overflow: 'hidden' }}>
              {(() => {
                const [sh, sm] = st.split(':').map(Number);
                const [eh, em] = et.split(':').map(Number);
                const s = sh + sm / 60;
                const e = eh + em / 60;
                const l = Math.max(0, ((s - 6) / 15) * 100);
                const w = Math.min(100 - l, ((e - s) / 15) * 100);
                return (
                  <div
                    style={{
                      position: 'absolute',
                      left: `${l}%`,
                      width: `${w}%`,
                      height: '100%',
                      background: '#2563eb',
                      borderRadius: 6,
                    }}
                  />
                );
              })()}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#94a3b8', marginTop: 2 }}>
              <span>06</span>
              <span>10</span>
              <span>14</span>
              <span>18</span>
              <span>21</span>
            </div>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {existing && (
              <button className="btn btn-danger btn-sm" onClick={onRequestDelete}>
                🗑️ Löschen
              </button>
            )}
            {existing && onAddAnother && (
              <button className="btn btn-outline btn-sm" onClick={onAddAnother} title="Weitere Schicht am selben Tag eintragen">
                + 2. Schicht
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-outline btn-sm" onClick={onClose}>
              Abbrechen
            </button>
            <button className="btn btn-primary btn-sm" onClick={() => save(false)} disabled={loading}>
              {loading ? '…' : existing ? '💾 Aktualisieren' : '✅ Speichern'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
