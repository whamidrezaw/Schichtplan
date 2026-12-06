import { useState, useEffect, useCallback } from 'react';
import { leavesAPI, swapsAPI } from '../../services/api';
import LoadingSpinner from '../Shared/LoadingSpinner';

const TYPE_META = {
  urlaub: { label: '🏖️ Urlaub', badge: 'badge-blue' },
  krank: { label: '🤒 Krank', badge: 'badge-red' },
  sonderurlaub: { label: '⭐ Sonderurlaub', badge: 'badge-amber' },
};

const STATUS_META = {
  pending: { label: 'Offen', badge: 'badge-amber' },
  approved: { label: 'Genehmigt', badge: 'badge-green' },
  rejected: { label: 'Abgelehnt', badge: 'badge-red' },
};

const AVAIL_META = {
  available: { label: '✓ Verfügbar', color: '#15803d', bg: '#dcfce7' },
  limited: { label: '⏱ Eingeschränkt', color: '#b45309', bg: '#fef3c7' },
  unavailable: { label: '✕ Nicht verfügbar', color: '#b91c1c', bg: '#fee2e2' },
};

const WEEKDAYS_DE = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'];

const fmtDate = (s) => {
  if (!s) return '';
  const [y, m, d] = String(s).slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
};

const fmtDateWithWeekday = (s) => {
  if (!s) return '';
  const iso = String(s).slice(0, 10);
  const dt = new Date(iso + 'T12:00:00');
  const wd = Number.isNaN(dt.getTime()) ? '' : `${WEEKDAYS_DE[dt.getDay()]} `;
  return `${wd}${fmtDate(iso)}`;
};

const fmtHours = (mins) => {
  const m = Number(mins) || 0;
  return `${(m / 60).toFixed(1).replace('.', ',')} Std.`;
};

const countDays = (start, end) => {
  const d1 = new Date(String(start).slice(0, 10) + 'T12:00:00');
  const d2 = new Date(String(end).slice(0, 10) + 'T12:00:00');
  return Math.round((d2 - d1) / 86400000) + 1;
};

export default function RequestsPanel({ users = [], onChanged }) {
  const [section, setSection] = useState('leaves'); // 'leaves' | 'swaps'
  const [filter, setFilter] = useState('all'); // 'all' | 'pending' | 'approved' | 'rejected'
  const [leaves, setLeaves] = useState([]);
  const [swaps, setSwaps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [comments, setComments] = useState({});
  const [swapTargets, setSwapTargets] = useState({});
  const [liveChecks, setLiveChecks] = useState({}); // { [swapId]: { loading, data, error } }
  const [arbzgPending, setArbzgPending] = useState({}); // { [swapId]: violations[] }
  const [msg, setMsg] = useState({ type: '', text: '' });

  const flash = (type, text) => {
    setMsg({ type, text });
    setTimeout(() => setMsg({ type: '', text: '' }), 5000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [lRes, sRes] = await Promise.all([leavesAPI.getAll(), swapsAPI.getAll()]);
      setLeaves(lRes.data || []);
      setSwaps(sRes.data || []);
      setLiveChecks({});
      setArbzgPending({});
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const employees = users.filter((u) => u.is_active && u.role === 'employee');
  const pendingLeavesCount = leaves.filter((l) => l.status === 'pending').length;
  const pendingSwapsCount = swaps.filter((s) => s.status === 'pending').length;

  const handleLeaveDecision = async (id, status) => {
    setBusyId(`l-${id}`);
    try {
      const { data } = await leavesAPI.review(id, {
        status,
        admin_comment: comments[`l-${id}`] || '',
      });
      flash('success', `✅ ${data.message}`);
      await loadAll();
      onChanged?.();
    } catch (err) {
      flash('danger', err.response?.data?.message || 'Fehler bei der Bearbeitung.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteLeave = async (leave) => {
    if (!confirm(`Urlaubs-/Abwesenheitsantrag von ${leave.user_name} (${fmtDate(leave.start_date)} – ${fmtDate(leave.end_date)}) wirklich dauerhaft löschen?`)) {
      return;
    }
    setBusyId(`l-${leave.id}`);
    try {
      const { data } = await leavesAPI.delete(leave.id);
      flash('success', `🗑️ ${data.message}`);
      await loadAll();
      onChanged?.();
    } catch (err) {
      flash('danger', err.response?.data?.message || 'Fehler beim Löschen.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteSwap = async (swap) => {
    if (!confirm(`Schichttausch-Anfrage von ${swap.requester_name} am ${fmtDate(swap.shift_date)} wirklich dauerhaft löschen?`)) {
      return;
    }
    setBusyId(`s-${swap.id}`);
    try {
      const { data } = await swapsAPI.delete(swap.id);
      flash('success', `🗑️ ${data.message}`);
      await loadAll();
      onChanged?.();
    } catch (err) {
      flash('danger', err.response?.data?.message || 'Fehler beim Löschen.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTargetChange = async (swap, newTargetId) => {
    setSwapTargets((t) => ({ ...t, [swap.id]: newTargetId }));
    setArbzgPending((p) => ({ ...p, [swap.id]: null }));

    if (!newTargetId) {
      setLiveChecks((c) => ({ ...c, [swap.id]: { loading: false, data: null, error: null } }));
      return;
    }

    setLiveChecks((c) => ({ ...c, [swap.id]: { loading: true, data: null, error: null } }));
    try {
      const { data } = await swapsAPI.checkTarget(swap.id, newTargetId);
      setLiveChecks((c) => ({ ...c, [swap.id]: { loading: false, data, error: null } }));
    } catch (err) {
      setLiveChecks((c) => ({
        ...c,
        [swap.id]: {
          loading: false,
          data: null,
          error: err.response?.data?.message || 'Prüfung fehlgeschlagen.',
        },
      }));
    }
  };

  const handleSwapDecision = async (swap, status, { overrideArbzg = false } = {}) => {
    const targetId = swapTargets[swap.id] ?? (swap.target_user_id || '');
    if (status === 'approved' && !targetId) {
      flash('danger', 'Bitte wählen Sie einen Ersatz-Mitarbeiter aus.');
      return;
    }
    setBusyId(`s-${swap.id}`);
    try {
      const { data } = await swapsAPI.review(swap.id, {
        status,
        target_user_id: targetId || null,
        admin_comment: comments[`s-${swap.id}`] || '',
        override_arbzg: overrideArbzg,
      });
      const warnText = data.availability_warning ? ` (${data.availability_warning})` : '';
      flash('success', `✅ ${data.message}${warnText}`);
      setArbzgPending((p) => ({ ...p, [swap.id]: null }));
      await loadAll();
      onChanged?.();
    } catch (err) {
      if (err.response?.status === 422 && err.response?.data?.code === 'ARBZG_WARNING') {
        setArbzgPending((p) => ({ ...p, [swap.id]: err.response.data.violations || [] }));
        flash('warn', '⚠️ ArbZG-Hinweis erkannt — bitte prüfen und bei Bedarf explizit bestätigen.');
      } else {
        flash('danger', err.response?.data?.message || 'Fehler bei der Bearbeitung.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const filteredLeaves = filter === 'all' ? leaves : leaves.filter((l) => l.status === filter);
  const filteredSwaps = filter === 'all' ? swaps : swaps.filter((s) => s.status === filter);

  return (
    <div className="card">
      {/* Sub-Navigation + Filter */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            className={`btn btn-sm ${section === 'leaves' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setSection('leaves')}
          >
            🏖️ Urlaub & Abwesenheit
            {pendingLeavesCount > 0 && (
              <span style={S.pill}>{pendingLeavesCount}</span>
            )}
          </button>
          <button
            className={`btn btn-sm ${section === 'swaps' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setSection('swaps')}
          >
            🔄 Schichttausch
            {pendingSwapsCount > 0 && (
              <span style={S.pill}>{pendingSwapsCount}</span>
            )}
          </button>
        </div>

        <div style={{ display: 'flex', gap: 4 }}>
          {[
            ['all', 'Alle'],
            ['pending', 'Offen'],
            ['approved', 'Genehmigt'],
            ['rejected', 'Abgelehnt'],
          ].map(([k, label]) => (
            <button
              key={k}
              className={`btn btn-sm ${filter === k ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setFilter(k)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {msg.text && <div className={`alert alert-${msg.type}`}>{msg.text}</div>}

      {loading ? (
        <LoadingSpinner />
      ) : section === 'leaves' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filteredLeaves.length === 0 && (
            <p style={{ color: '#94a3b8', textAlign: 'center', padding: '32px 0' }}>
              Keine Urlaubs- oder Abwesenheitsanträge gefunden.
            </p>
          )}
          {filteredLeaves.map((l) => {
            const tm = TYPE_META[l.type] || TYPE_META.urlaub;
            const sm = STATUS_META[l.status] || STATUS_META.pending;
            const days = countDays(l.start_date, l.end_date);
            const isBusy = busyId === `l-${l.id}`;
            return (
              <div key={l.id} style={S.item}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 15, color: '#1e293b' }}>{l.user_name}</strong>
                      <span className={`badge ${tm.badge}`}>{tm.label}</span>
                      <span className={`badge ${sm.badge}`}>{sm.label}</span>
                    </div>
                    <div style={{ fontSize: 13, color: '#475569', marginTop: 4 }}>
                      📅 <strong>{fmtDate(l.start_date)}</strong> – <strong>{fmtDate(l.end_date)}</strong> ({days} {days === 1 ? 'Tag' : 'Tage'})
                    </div>
                    {l.reason && (
                      <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>💬 {l.reason}</div>
                    )}
                    {l.admin_comment && (
                      <div style={{ fontSize: 12, color: '#1e40af', marginTop: 4 }}>
                        ↳ Kommentar ({l.reviewer_name || 'Admin'}): {l.admin_comment}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 260 }}>
                    <input
                      className="form-input"
                      style={{ padding: '6px 10px', fontSize: 12 }}
                      placeholder="Optionaler Kommentar..."
                      value={comments[`l-${l.id}`] || ''}
                      onChange={(e) => setComments((c) => ({ ...c, [`l-${l.id}`]: e.target.value }))}
                    />
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {l.status !== 'approved' && (
                        <button
                          className="btn btn-primary btn-sm"
                          style={{ flex: 1, justifyContent: 'center', background: '#059669' }}
                          disabled={isBusy}
                          onClick={() => handleLeaveDecision(l.id, 'approved')}
                        >
                          ✅ Genehmigen
                        </button>
                      )}
                      {l.status !== 'rejected' && (
                        <button
                          className="btn btn-danger btn-sm"
                          style={{ flex: 1, justifyContent: 'center' }}
                          disabled={isBusy}
                          onClick={() => handleLeaveDecision(l.id, 'rejected')}
                        >
                          ✕ Ablehnen
                        </button>
                      )}
                      <button
                        className="btn btn-outline btn-sm"
                        style={{ color: '#b91c1c', borderColor: '#fecaca' }}
                        disabled={isBusy}
                        onClick={() => handleDeleteLeave(l)}
                        title="Antrag dauerhaft löschen"
                      >
                        🗑️ Löschen
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {filteredSwaps.length === 0 && (
            <p style={{ color: '#94a3b8', textAlign: 'center', padding: '32px 0' }}>
              Keine Schichttausch-Anfragen gefunden.
            </p>
          )}
          {filteredSwaps.map((sw) => {
            const sm = STATUS_META[sw.status] || STATUS_META.pending;
            const isBusy = busyId === `s-${sw.id}`;
            const selectedTarget = swapTargets[sw.id] !== undefined ? swapTargets[sw.id] : (sw.target_user_id || '');
            const selectedEmp = employees.find((e) => String(e.id) === String(selectedTarget));
            const targetDisplayName = selectedEmp?.name || sw.target_user_name || null;

            const liveState = liveChecks[sw.id];
            const assessment = liveState !== undefined ? liveState.data : sw.target_assessment;
            const isChecking = Boolean(liveState?.loading);
            const otherReqShifts = (sw.requester_day_shifts || []).filter((s) => !s.is_swapped_shift);
            const pendingViolations = arbzgPending[sw.id];

            return (
              <div key={sw.id} style={S.swapCard}>
                {/* Kopfzeile */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 700, fontSize: 15, color: '#0f172a' }}>
                      🔄 {sw.requester_name}
                    </span>
                    <span style={{ color: '#94a3b8', fontWeight: 700 }}>→</span>
                    <span style={{ fontWeight: 700, fontSize: 14, color: targetDisplayName ? '#2563eb' : '#64748b' }}>
                      {targetDisplayName || 'Offener Tausch (Ersatz noch offen)'}
                    </span>
                    <span className={`badge ${sm.badge}`}>{sm.label}</span>
                  </div>
                  <div style={{ fontSize: 12, color: '#64748b' }}>
                    📅 <strong>{fmtDateWithWeekday(sw.shift_date)}</strong>
                  </div>
                </div>

                {/* 2-Spalten-Vergleich: Antragsteller vs. Ersatz-Mitarbeiter */}
                <div style={S.compareGrid}>
                  {/* Linke Box: Antragsteller & zu tauschende Schicht */}
                  <div style={S.infoBox}>
                    <div style={S.boxTitle}>1. Antragsteller & betroffene Schicht</div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#1e293b' }}>{sw.requester_name}</div>
                    <div style={{ fontSize: 13, color: '#334155', marginTop: 4 }}>
                      ⏰ <strong>{sw.start_time?.slice(0, 5)} – {sw.end_time?.slice(0, 5)} Uhr</strong>
                      {' '}· Pause: {sw.break_minutes || 0} Min. · Netto: <strong>{fmtHours(sw.shift_net_minutes)}</strong>
                    </div>
                    {sw.shift_notes && (
                      <div style={{ fontSize: 12, color: '#475569', marginTop: 3 }}>📝 Schichtnotiz: {sw.shift_notes}</div>
                    )}
                    {otherReqShifts.length > 0 && (
                      <div style={{ fontSize: 12, color: '#475569', marginTop: 4 }}>
                        ➕ Weitere eigene Schicht am selben Tag:{' '}
                        {otherReqShifts.map((s) => `${s.start_time}–${s.end_time} Uhr`).join(', ')}
                      </div>
                    )}
                    {sw.reason ? (
                      <div style={{ fontSize: 12, color: '#475569', marginTop: 6, background: '#f1f5f9', padding: '5px 8px', borderRadius: 6 }}>
                        💬 <strong>Grund:</strong> {sw.reason}
                      </div>
                    ) : (
                      <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 6 }}>Kein Grund angegeben.</div>
                    )}
                  </div>

                  {/* Rechte Box: Tagesstatus & Einsatzprüfung des Ersatz-Mitarbeiters */}
                  <div style={S.infoBox}>
                    <div style={S.boxTitle}>2. Status des Ersatz-Mitarbeiters am {fmtDate(sw.shift_date)}</div>
                    {sw.status === 'approved' ? (
                      <div style={{ fontSize: 13, color: '#475569' }}>
                        Ersatz-Mitarbeiter: <strong>{sw.target_user_name || '—'}</strong>
                        {sw.admin_comment && (
                          <div style={{ fontSize: 12, color: '#1e40af', marginTop: 6 }}>
                            ↳ Kommentar ({sw.reviewer_name || 'Admin'}): {sw.admin_comment}
                          </div>
                        )}
                      </div>
                    ) : isChecking ? (
                      <div style={{ fontSize: 12.5, color: '#64748b', padding: '6px 0' }}>⏳ Prüfe Dienstplan, Urlaub & Ruhezeiten…</div>
                    ) : !selectedTarget ? (
                      <div style={{ fontSize: 12.5, color: '#64748b' }}>
                        Noch kein Ersatz-Mitarbeiter gewählt. Bitte unten einen Kollegen auswählen, um Dienstplan, Verfügbarkeit und 11-Std.-Ruhezeit live zu prüfen.
                      </div>
                    ) : !assessment ? (
                      <div style={{ fontSize: 12.5, color: '#b91c1c' }}>
                        {liveState?.error || 'Keine Prüfdaten verfügbar.'}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: '#1e293b' }}>{targetDisplayName}</div>

                        {/* Tagesstatus: Frei / Bereits im Dienst / Urlaub */}
                        {assessment.leave ? (
                          <div style={S.tagDanger}>
                            🏖️ Genehmigte Abwesenheit: <strong>{assessment.leave.label}</strong> ({fmtDate(assessment.leave.start_date)} – {fmtDate(assessment.leave.end_date)})
                          </div>
                        ) : assessment.same_day_shifts.length > 0 ? (
                          <div style={S.tagWarn}>
                            ⚠️ <strong>Bereits im Dienst an diesem Tag:</strong>{' '}
                            {assessment.same_day_shifts.map((s) => `${s.start_time}–${s.end_time} Uhr (${fmtHours(s.net_minutes)})`).join(', ')}
                          </div>
                        ) : (
                          <div style={S.tagOk}>
                            ✅ <strong>Frei</strong> — keine eigene Schicht am {fmtDate(sw.shift_date)}
                          </div>
                        )}

                        {/* Verfügbarkeit */}
                        {assessment.availability && (
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 600,
                              padding: '4px 8px',
                              borderRadius: 6,
                              background: (AVAIL_META[assessment.availability.status] || AVAIL_META.available).bg,
                              color: (AVAIL_META[assessment.availability.status] || AVAIL_META.available).color,
                            }}
                          >
                            Verfügbarkeit: {(AVAIL_META[assessment.availability.status] || {}).label}
                            {assessment.availability.start_time && assessment.availability.end_time
                              ? ` (${assessment.availability.start_time}–${assessment.availability.end_time} Uhr)`
                              : ''}
                            {assessment.availability.note ? ` · „${assessment.availability.note}“` : ''}
                          </div>
                        )}

                        {/* Nachbarschichten (Vortag / Folgetag) für 11h-Ruhezeit-Kontext */}
                        {assessment.adjacent_shifts.length > 0 && (
                          <div style={{ fontSize: 12, color: '#475569' }}>
                            📆 Nachbarschichten:{' '}
                            {assessment.adjacent_shifts
                              .map((s) => `${fmtDate(s.shift_date)} (${s.start_time}–${s.end_time})`)
                              .join(' · ')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Live Konflikt- & ArbZG-Ampel (bei offenen oder erneut geprüften Anfragen mit gewähltem Ersatz) */}
                {sw.status !== 'approved' && assessment && !isChecking && (
                  <div style={{ marginTop: 10 }}>
                    {assessment.overlap && (
                      <div className="alert alert-danger" style={{ marginBottom: 6, fontSize: 12.5 }}>
                        ⛔ <strong>Zeitliche Überschneidung:</strong> {targetDisplayName} arbeitet bereits am{' '}
                        {fmtDate(assessment.overlap.shift_date)} ({assessment.overlap.start_time}–{assessment.overlap.end_time} Uhr). Übertragung nicht möglich.
                      </div>
                    )}

                    {assessment.arbzg_violations.length > 0 && (
                      <div className="alert alert-warn" style={{ marginBottom: 6, fontSize: 12.5 }}>
                        <div style={{ fontWeight: 700, marginBottom: 4 }}>
                          ⚠️ Arbeitszeitgesetz-Prüfung (ArbZG — Ruhezeit / Höchstarbeitszeit / Pause):
                        </div>
                        <ul style={{ margin: '0 0 0 18px', padding: 0 }}>
                          {assessment.arbzg_violations.map((v, idx) => (
                            <li key={idx} style={{ marginBottom: 2 }}>{v.message}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {!assessment.overlap && !assessment.leave && assessment.arbzg_violations.length === 0 && (
                      <div style={{ ...S.tagOk, padding: '7px 10px' }}>
                        ✅ <strong>Prüfung bestanden:</strong> Keine Überschneidung, kein Urlaubskonflikt und alle ArbZG-Regeln (inkl. 11 Std. Ruhezeit) werden eingehalten.
                      </div>
                    )}
                  </div>
                )}

                {/* Explizite ArbZG-Bestätigung nach Klick auf Genehmigen */}
                {sw.status !== 'approved' && pendingViolations && pendingViolations.length > 0 && (
                  <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 8, background: '#fffbeb', border: '1px solid #f59e0b' }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: '#92400e', marginBottom: 6 }}>
                      ⚠️ Möchten Sie die Schicht trotz ArbZG-Warnung übertragen? Diese Ausnahme wird im Änderungsprotokoll vermerkt.
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        className="btn btn-sm"
                        style={{ background: '#d97706', color: '#fff' }}
                        disabled={isBusy}
                        onClick={() => handleSwapDecision(sw, 'approved', { overrideArbzg: true })}
                      >
                        ⚠️ Trotz ArbZG-Warnung übertragen
                      </button>
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => setArbzgPending((p) => ({ ...p, [sw.id]: null }))}
                      >
                        Abbrechen
                      </button>
                    </div>
                  </div>
                )}

                {/* Aktionsleiste für alle Tauschanfragen (Genehmigen / Ablehnen / Löschen) */}
                {sw.status !== 'approved' ? (
                  <div style={S.actionBar}>
                    <select
                      className="form-input form-select"
                      style={{ flex: '1 1 200px', padding: '7px 10px', fontSize: 13 }}
                      value={selectedTarget}
                      onChange={(e) => handleTargetChange(sw, e.target.value)}
                    >
                      <option value="">-- Ersatz-Mitarbeiter wählen --</option>
                      {employees
                        .filter((e) => e.id !== sw.requester_id)
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}
                          </option>
                        ))}
                    </select>
                    <input
                      className="form-input"
                      style={{ flex: '1 1 200px', padding: '7px 10px', fontSize: 13 }}
                      placeholder="Optionaler Kommentar für Mitarbeiter..."
                      value={comments[`s-${sw.id}`] || ''}
                      onChange={(e) => setComments((c) => ({ ...c, [`s-${sw.id}`]: e.target.value }))}
                    />
                    <div style={{ display: 'flex', gap: 6, flex: '0 0 auto', flexWrap: 'wrap' }}>
                      <button
                        className="btn btn-primary btn-sm"
                        style={{ background: '#059669' }}
                        disabled={isBusy || Boolean(assessment?.overlap) || Boolean(assessment?.leave)}
                        onClick={() => handleSwapDecision(sw, 'approved')}
                      >
                        ✅ Genehmigen
                      </button>
                      {sw.status !== 'rejected' && (
                        <button
                          className="btn btn-danger btn-sm"
                          disabled={isBusy}
                          onClick={() => handleSwapDecision(sw, 'rejected')}
                        >
                          ✕ Ablehnen
                        </button>
                      )}
                      <button
                        className="btn btn-outline btn-sm"
                        style={{ color: '#b91c1c', borderColor: '#fecaca' }}
                        disabled={isBusy}
                        onClick={() => handleDeleteSwap(sw)}
                        title="Tauschanfrage dauerhaft löschen"
                      >
                        🗑️ Löschen
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ ...S.actionBar, justifyContent: 'flex-end' }}>
                    <button
                      className="btn btn-outline btn-sm"
                      style={{ color: '#b91c1c', borderColor: '#fecaca' }}
                      disabled={isBusy}
                      onClick={() => handleDeleteSwap(sw)}
                      title="Eintrag dauerhaft löschen"
                    >
                      🗑️ Löschen
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const S = {
  item: {
    border: '1px solid #e2e8f0',
    borderRadius: 10,
    padding: '12px 14px',
    background: '#f8fafc',
  },
  swapCard: {
    border: '1px solid #cbd5e1',
    borderRadius: 12,
    padding: '14px 16px',
    background: '#ffffff',
    boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
  },
  compareGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
    gap: 10,
  },
  infoBox: {
    background: '#f8fafc',
    border: '1px solid #e2e8f0',
    borderRadius: 8,
    padding: '10px 12px',
  },
  boxTitle: {
    fontSize: 11,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
    color: '#64748b',
    marginBottom: 5,
  },
  tagOk: {
    fontSize: 12.5,
    color: '#15803d',
    background: '#dcfce7',
    padding: '5px 8px',
    borderRadius: 6,
  },
  tagWarn: {
    fontSize: 12.5,
    color: '#92400e',
    background: '#fef3c7',
    padding: '5px 8px',
    borderRadius: 6,
  },
  tagDanger: {
    fontSize: 12.5,
    color: '#b91c1c',
    background: '#fee2e2',
    padding: '5px 8px',
    borderRadius: 6,
  },
  actionBar: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTop: '1px solid #e2e8f0',
    alignItems: 'center',
  },
  pill: {
    background: '#ef4444',
    color: '#fff',
    borderRadius: 99,
    padding: '0 6px',
    fontSize: 11,
    fontWeight: 700,
    marginLeft: 4,
  },
};
