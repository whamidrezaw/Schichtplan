import { useState, useEffect, useCallback } from 'react';
import { leavesAPI, swapsAPI, shiftsAPI } from '../../services/api';
import LoadingSpinner from '../Shared/LoadingSpinner';

const TYPE_META = {
  urlaub: { label: '🏖️ Urlaub', badge: 'badge-blue' },
  krank: { label: '🤒 Krankmeldung', badge: 'badge-red' },
  sonderurlaub: { label: '⭐ Sonderurlaub', badge: 'badge-amber' },
};

const STATUS_META = {
  pending: { label: 'Offen', badge: 'badge-amber' },
  approved: { label: 'Genehmigt', badge: 'badge-green' },
  rejected: { label: 'Abgelehnt', badge: 'badge-red' },
};

const fmtLocal = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const fmtDate = (s) => {
  if (!s) return '';
  const [y, m, d] = String(s).slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
};

export default function EmployeeRequests({ mode = 'leaves' }) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });

  // Urlaub State
  const [leaves, setLeaves] = useState([]);
  const [leaveForm, setLeaveForm] = useState({
    type: 'urlaub',
    start_date: fmtLocal(new Date()),
    end_date: fmtLocal(new Date()),
    reason: '',
  });

  // Schichttausch State
  const [swaps, setSwaps] = useState([]);
  const [myUpcomingShifts, setMyUpcomingShifts] = useState([]);
  const [colleagues, setColleagues] = useState([]);
  const [swapForm, setSwapForm] = useState({
    shift_id: '',
    target_user_id: '',
    reason: '',
  });

  const flash = (type, text) => {
    setMsg({ type, text });
    setTimeout(() => setMsg({ type: '', text: '' }), 3500);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      if (mode === 'leaves') {
        const { data } = await leavesAPI.getAll();
        setLeaves(data || []);
      } else {
        const now = new Date();
        const nextMonth = now.getMonth() === 11 ? 1 : now.getMonth() + 2;
        const nextYear = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
        const today = fmtLocal(now);

        const [swRes, colRes, m1Res, m2Res] = await Promise.all([
          swapsAPI.getAll(),
          swapsAPI.getColleagues(),
          shiftsAPI.getByMonth(now.getFullYear(), now.getMonth() + 1),
          shiftsAPI.getByMonth(nextYear, nextMonth),
        ]);

        setSwaps(swRes.data || []);
        setColleagues(colRes.data || []);
        const combined = [...(m1Res.data.shifts || []), ...(m2Res.data.shifts || [])]
          .map((s) => ({ ...s, shift_date: String(s.shift_date).slice(0, 10) }))
          .filter((s) => s.shift_date >= today)
          .sort((a, b) => a.shift_date.localeCompare(b.shift_date) || a.start_time.localeCompare(b.start_time));
        setMyUpcomingShifts(combined);
      }
    } catch (e) {
      console.error(e);
      flash('danger', 'Daten konnten nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const submitLeave = async (e) => {
    e.preventDefault();
    if (leaveForm.start_date > leaveForm.end_date) {
      flash('danger', 'Enddatum muss am oder nach dem Startdatum liegen.');
      return;
    }
    setSubmitting(true);
    try {
      await leavesAPI.create(leaveForm);
      flash('success', '✅ Antrag erfolgreich eingereicht.');
      setLeaveForm((f) => ({ ...f, reason: '' }));
      await loadData();
    } catch (err) {
      flash('danger', err.response?.data?.message || 'Fehler beim Einreichen.');
    } finally {
      setSubmitting(false);
    }
  };

  const cancelLeave = async (id) => {
    if (!confirm('Antrag wirklich stornieren?')) return;
    try {
      await leavesAPI.delete(id);
      flash('success', '✅ Antrag storniert.');
      await loadData();
    } catch (err) {
      flash('danger', err.response?.data?.message || 'Fehler.');
    }
  };

  const submitSwap = async (e) => {
    e.preventDefault();
    if (!swapForm.shift_id) {
      flash('danger', 'Bitte eine Schicht auswählen.');
      return;
    }
    setSubmitting(true);
    try {
      await swapsAPI.create({
        shift_id: parseInt(swapForm.shift_id, 10),
        target_user_id: swapForm.target_user_id ? parseInt(swapForm.target_user_id, 10) : null,
        reason: swapForm.reason,
      });
      flash('success', '✅ Tauschanfrage gesendet.');
      setSwapForm({ shift_id: '', target_user_id: '', reason: '' });
      await loadData();
    } catch (err) {
      flash('danger', err.response?.data?.message || 'Fehler beim Senden.');
    } finally {
      setSubmitting(false);
    }
  };

  const cancelSwap = async (id) => {
    if (!confirm('Tauschanfrage wirklich stornieren?')) return;
    try {
      await swapsAPI.delete(id);
      flash('success', '✅ Anfrage storniert.');
      await loadData();
    } catch (err) {
      flash('danger', err.response?.data?.message || 'Fehler.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {msg.text && <div className={`alert alert-${msg.type}`}>{msg.text}</div>}

      {mode === 'leaves' ? (
        <>
          {/* Urlaub / Krank Formular */}
          <div className="card">
            <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12, color: '#1e293b' }}>
              🏖️ Urlaub oder Abwesenheit beantragen
            </h3>
            <form onSubmit={submitLeave}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <div className="form-group">
                  <label className="form-label">Art *</label>
                  <select
                    className="form-input form-select"
                    value={leaveForm.type}
                    onChange={(e) => setLeaveForm((f) => ({ ...f, type: e.target.value }))}
                  >
                    <option value="urlaub">🏖️ Urlaub</option>
                    <option value="krank">🤒 Krankmeldung</option>
                    <option value="sonderurlaub">⭐ Sonderurlaub / Frei</option>
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Von *</label>
                  <input
                    className="form-input"
                    type="date"
                    value={leaveForm.start_date}
                    onChange={(e) => setLeaveForm((f) => ({ ...f, start_date: e.target.value, end_date: e.target.value > f.end_date ? e.target.value : f.end_date }))}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Bis *</label>
                  <input
                    className="form-input"
                    type="date"
                    value={leaveForm.end_date}
                    min={leaveForm.start_date}
                    onChange={(e) => setLeaveForm((f) => ({ ...f, end_date: e.target.value }))}
                    required
                  />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Notiz / Grund (optional)</label>
                <input
                  className="form-input"
                  type="text"
                  maxLength={250}
                  placeholder="z.B. Familienurlaub, Arzttermin..."
                  value={leaveForm.reason}
                  onChange={(e) => setLeaveForm((f) => ({ ...f, reason: e.target.value }))}
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Wird gesendet…' : '📨 Antrag einreichen'}
              </button>
            </form>
          </div>

          {/* Meine Anträge */}
          <div className="card">
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12, color: '#1e293b' }}>
              Meine Anträge ({leaves.length})
            </h3>
            {loading ? (
              <LoadingSpinner />
            ) : leaves.length === 0 ? (
              <p style={{ color: '#94a3b8', fontSize: 13, textAlign: 'center', padding: '20px 0' }}>
                Noch keine Anträge vorhanden.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {leaves.map((l) => {
                  const tm = TYPE_META[l.type] || TYPE_META.urlaub;
                  const sm = STATUS_META[l.status] || STATUS_META.pending;
                  return (
                    <div key={l.id} style={S.item}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                        <div>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <span className={`badge ${tm.badge}`}>{tm.label}</span>
                            <span className={`badge ${sm.badge}`}>{sm.label}</span>
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 600, color: '#1e293b', marginTop: 4 }}>
                            📅 {fmtDate(l.start_date)} – {fmtDate(l.end_date)}
                          </div>
                          {l.reason && <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>💬 {l.reason}</div>}
                          {l.admin_comment && (
                            <div style={{ fontSize: 12, color: '#1e40af', marginTop: 2 }}>
                              ↳ Antwort: {l.admin_comment}
                            </div>
                          )}
                        </div>
                        {l.status === 'pending' && (
                          <button className="btn btn-outline btn-sm" onClick={() => cancelLeave(l.id)}>
                            Stornieren
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          {/* Schichttausch Formular */}
          <div className="card">
            <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12, color: '#1e293b' }}>
              🔄 Schichttausch anfragen
            </h3>
            <form onSubmit={submitSwap}>
              <div className="form-group">
                <label className="form-label">Schicht zum Tauschen *</label>
                <select
                  className="form-input form-select"
                  value={swapForm.shift_id}
                  onChange={(e) => setSwapForm((f) => ({ ...f, shift_id: e.target.value }))}
                  required
                >
                  <option value="">-- Kommende Schicht auswählen --</option>
                  {myUpcomingShifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {fmtDate(s.shift_date)} · {s.start_time.slice(0, 5)}–{s.end_time.slice(0, 5)} Uhr
                      {s.notes ? ` (${s.notes})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Wunsch-Kollege (optional)</label>
                <select
                  className="form-input form-select"
                  value={swapForm.target_user_id}
                  onChange={(e) => setSwapForm((f) => ({ ...f, target_user_id: e.target.value }))}
                >
                  <option value="">Beliebiger Kollege (offener Tausch)</option>
                  {colleagues.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Grund (optional)</label>
                <input
                  className="form-input"
                  type="text"
                  maxLength={250}
                  placeholder="z.B. Privater Termin..."
                  value={swapForm.reason}
                  onChange={(e) => setSwapForm((f) => ({ ...f, reason: e.target.value }))}
                />
              </div>

              <button type="submit" className="btn btn-primary" disabled={submitting || myUpcomingShifts.length === 0}>
                {submitting ? 'Wird gesendet…' : '🔄 Tauschanfrage senden'}
              </button>
            </form>
          </div>

          {/* Tauschanfragen Liste */}
          <div className="card">
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 12, color: '#1e293b' }}>
              Meine Tauschanfragen ({swaps.length})
            </h3>
            {loading ? (
              <LoadingSpinner />
            ) : swaps.length === 0 ? (
              <p style={{ color: '#94a3b8', fontSize: 13, textAlign: 'center', padding: '20px 0' }}>
                Keine Tauschanfragen vorhanden.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {swaps.map((sw) => {
                  const sm = STATUS_META[sw.status] || STATUS_META.pending;
                  return (
                    <div key={sw.id} style={S.item}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                        <div>
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 13 }}>{sw.requester_name}</strong>
                            <span style={{ color: '#94a3b8' }}>→</span>
                            <span style={{ fontSize: 13, color: '#2563eb', fontWeight: 600 }}>
                              {sw.target_user_name || 'Offener Tausch'}
                            </span>
                            <span className={`badge ${sm.badge}`}>{sm.label}</span>
                          </div>
                          <div style={{ fontSize: 13, color: '#475569', marginTop: 4 }}>
                            📅 {fmtDate(sw.shift_date)} · ⏰ {sw.start_time?.slice(0, 5)}–{sw.end_time?.slice(0, 5)} Uhr
                          </div>
                          {sw.reason && <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>💬 {sw.reason}</div>}
                          {sw.admin_comment && (
                            <div style={{ fontSize: 12, color: '#1e40af', marginTop: 2 }}>
                              ↳ Antwort: {sw.admin_comment}
                            </div>
                          )}
                        </div>
                        {sw.status === 'pending' && (
                          <button className="btn btn-outline btn-sm" onClick={() => cancelSwap(sw.id)}>
                            Stornieren
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

const S = {
  item: {
    border: '1px solid #e2e8f0',
    borderRadius: 10,
    padding: '10px 14px',
    background: '#f8fafc',
  },
};
