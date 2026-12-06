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

const fmtDate = (s) => {
  if (!s) return '';
  const [y, m, d] = String(s).slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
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
  const [msg, setMsg] = useState({ type: '', text: '' });

  const flash = (type, text) => {
    setMsg({ type, text });
    setTimeout(() => setMsg({ type: '', text: '' }), 3500);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [lRes, sRes] = await Promise.all([leavesAPI.getAll(), swapsAPI.getAll()]);
      setLeaves(lRes.data || []);
      setSwaps(sRes.data || []);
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

  const handleSwapDecision = async (swap, status) => {
    const targetId = swapTargets[swap.id] || swap.target_user_id || '';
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

                  {l.status === 'pending' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 240 }}>
                      <input
                        className="form-input"
                        style={{ padding: '6px 10px', fontSize: 12 }}
                        placeholder="Optionaler Kommentar..."
                        value={comments[`l-${l.id}`] || ''}
                        onChange={(e) => setComments((c) => ({ ...c, [`l-${l.id}`]: e.target.value }))}
                      />
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          className="btn btn-primary btn-sm"
                          style={{ flex: 1, justifyContent: 'center', background: '#059669' }}
                          disabled={isBusy}
                          onClick={() => handleLeaveDecision(l.id, 'approved')}
                        >
                          ✅ Genehmigen
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          style={{ flex: 1, justifyContent: 'center' }}
                          disabled={isBusy}
                          onClick={() => handleLeaveDecision(l.id, 'rejected')}
                        >
                          ✕ Ablehnen
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filteredSwaps.length === 0 && (
            <p style={{ color: '#94a3b8', textAlign: 'center', padding: '32px 0' }}>
              Keine Schichttausch-Anfragen gefunden.
            </p>
          )}
          {filteredSwaps.map((sw) => {
            const sm = STATUS_META[sw.status] || STATUS_META.pending;
            const isBusy = busyId === `s-${sw.id}`;
            const selectedTarget = swapTargets[sw.id] ?? (sw.target_user_id || '');
            return (
              <div key={sw.id} style={S.item}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 15, color: '#1e293b' }}>{sw.requester_name}</strong>
                      <span style={{ color: '#94a3b8' }}>→</span>
                      <strong style={{ fontSize: 14, color: '#2563eb' }}>
                        {sw.target_user_name || 'Offener Tausch (beliebig)'}
                      </strong>
                      <span className={`badge ${sm.badge}`}>{sm.label}</span>
                    </div>
                    <div style={{ fontSize: 13, color: '#475569', marginTop: 4 }}>
                      📅 <strong>{fmtDate(sw.shift_date)}</strong> · ⏰ {sw.start_time?.slice(0, 5)} – {sw.end_time?.slice(0, 5)} Uhr
                    </div>
                    {sw.reason && (
                      <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>💬 {sw.reason}</div>
                    )}
                    {sw.admin_comment && (
                      <div style={{ fontSize: 12, color: '#1e40af', marginTop: 4 }}>
                        ↳ Kommentar ({sw.reviewer_name || 'Admin'}): {sw.admin_comment}
                      </div>
                    )}
                  </div>

                  {sw.status === 'pending' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 260 }}>
                      <select
                        className="form-input form-select"
                        style={{ padding: '6px 10px', fontSize: 12 }}
                        value={selectedTarget}
                        onChange={(e) => setSwapTargets((t) => ({ ...t, [sw.id]: e.target.value }))}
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
                        style={{ padding: '6px 10px', fontSize: 12 }}
                        placeholder="Optionaler Kommentar..."
                        value={comments[`s-${sw.id}`] || ''}
                        onChange={(e) => setComments((c) => ({ ...c, [`s-${sw.id}`]: e.target.value }))}
                      />
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          className="btn btn-primary btn-sm"
                          style={{ flex: 1, justifyContent: 'center', background: '#059669' }}
                          disabled={isBusy}
                          onClick={() => handleSwapDecision(sw, 'approved')}
                        >
                          ✅ Übertragen
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          style={{ flex: 1, justifyContent: 'center' }}
                          disabled={isBusy}
                          onClick={() => handleSwapDecision(sw, 'rejected')}
                        >
                          ✕ Ablehnen
                        </button>
                      </div>
                    </div>
                  )}
                </div>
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
