import { useState, useEffect, useCallback, useMemo } from 'react';
import { availabilityAPI } from '../../services/api';
import { DE_MONTHS, DE_DOW, fmtLocal } from '../../utils/dateUtils';
import LoadingSpinner from '../Shared/LoadingSpinner';

const STATUS_META = {
  available:   { label: '🟢 Verfügbar', badge: 'badge-green', bg: '#f0fdf4', border: '#bbf7d0' },
  limited:     { label: '🟡 Eingeschränkt', badge: 'badge-amber', bg: '#fffbeb', border: '#fde68a' },
  unavailable: { label: '🔴 Nicht verfügbar', badge: 'badge-red', bg: '#fef2f2', border: '#fecaca' },
};

export default function AvailabilityPanel() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingDate, setEditingDate] = useState(null);
  const [form, setForm] = useState({ status: 'available', start_time: '08:00', end_time: '16:00', note: '' });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });

  const flash = (type, text) => {
    setMsg({ type, text });
    setTimeout(() => setMsg({ type: '', text: '' }), 3000);
  };

  const loadMonth = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await availabilityAPI.getByMonth(year, month);
      setItems((data.availabilities || []).map((a) => ({ ...a, avail_date: String(a.avail_date).slice(0, 10) })));
    } catch {
      flash('danger', 'Verfügbarkeiten konnten nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useEffect(() => {
    loadMonth();
  }, [loadMonth]);

  const byDate = useMemo(() => {
    const map = {};
    items.forEach((a) => {
      map[a.avail_date] = a;
    });
    return map;
  }, [items]);

  const days = useMemo(() => {
    const count = new Date(year, month, 0).getDate();
    return Array.from({ length: count }, (_, i) => {
      const d = new Date(year, month - 1, i + 1);
      return {
        n: i + 1,
        date: fmtLocal(d),
        dow: d.getDay(),
        label: `${DE_DOW[d.getDay()]}, ${String(i + 1).padStart(2, '0')}.${String(month).padStart(2, '0')}.`,
      };
    });
  }, [year, month]);

  const todayStr = fmtLocal(new Date());

  const jumpToday = () => {
    const t = new Date();
    setEditingDate(null);
    setYear(t.getFullYear());
    setMonth(t.getMonth() + 1);
  };

  const prevM = () => {
    setEditingDate(null);
    if (month === 1) { setYear((y) => y - 1); setMonth(12); } else setMonth((m) => m - 1);
  };
  const nextM = () => {
    setEditingDate(null);
    if (month === 12) { setYear((y) => y + 1); setMonth(1); } else setMonth((m) => m + 1);
  };

  const openEditor = (dateStr) => {
    if (editingDate === dateStr) {
      setEditingDate(null);
      return;
    }
    const existing = byDate[dateStr];
    setForm({
      status: existing?.status || 'available',
      start_time: existing?.start_time?.slice(0, 5) || '08:00',
      end_time: existing?.end_time?.slice(0, 5) || '16:00',
      note: existing?.note || '',
    });
    setEditingDate(dateStr);
  };

  const handleSave = async (dateStr) => {
    setSaving(true);
    try {
      await availabilityAPI.upsert({
        avail_date: dateStr,
        status: form.status,
        start_time: form.status === 'limited' ? form.start_time : null,
        end_time: form.status === 'limited' ? form.end_time : null,
        note: form.note,
      });
      flash('success', '✅ Verfügbarkeit gespeichert.');
      setEditingDate(null);
      await loadMonth();
    } catch (err) {
      flash('danger', err.response?.data?.message || 'Fehler beim Speichern.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async (dateStr) => {
    setSaving(true);
    try {
      await availabilityAPI.remove(dateStr);
      flash('success', '✅ Eintrag zurückgesetzt.');
      setEditingDate(null);
      await loadMonth();
    } catch {
      flash('danger', 'Fehler beim Zurücksetzen.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div>
          <h3 style={{ fontSize: 16, fontWeight: 700, color: '#1e293b' }}>🟢 Meine Verfügbarkeit</h3>
          <p style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
            Tippe auf einen Tag, um deine Verfügbarkeit für die Schichtplanung anzugeben
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button className="btn btn-outline btn-sm" onClick={prevM}>←</button>
          <span style={{ fontSize: 14, fontWeight: 700, minWidth: 112, textAlign: 'center' }}>
            {DE_MONTHS[month - 1]} {year}
          </span>
          <button className="btn btn-outline btn-sm" onClick={nextM}>→</button>
          <button
            className="btn btn-outline btn-sm"
            onClick={jumpToday}
            style={{ borderColor: '#93c5fd', color: '#1d4ed8', background: '#eff6ff' }}
          >
            📍 Heute
          </button>
        </div>
      </div>

      {msg.text && <div className={`alert alert-${msg.type}`}>{msg.text}</div>}

      {loading ? (
        <LoadingSpinner />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {days.map((day) => {
            const avail = byDate[day.date];
            const meta = avail ? STATUS_META[avail.status] : null;
            const isOpen = editingDate === day.date;
            const isSun = day.dow === 0;
            const isToday = day.date === todayStr;

            return (
              <div
                key={day.date}
                style={{
                  border: `1px solid ${isOpen || isToday ? '#2563eb' : meta ? meta.border : '#e2e8f0'}`,
                  borderLeft: isToday ? '4px solid #2563eb' : undefined,
                  background: meta ? meta.bg : isToday ? '#eff6ff' : isSun ? '#f8fafc' : '#fff',
                  borderRadius: 10,
                  padding: '9px 12px',
                  opacity: isSun && !avail && !isOpen ? 0.65 : 1,
                }}
              >
                <div
                  onClick={() => openEditor(day.date)}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', gap: 8, flexWrap: 'wrap' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 13.5, fontWeight: 700, color: isToday ? '#1d4ed8' : isSun ? '#94a3b8' : '#1e293b', minWidth: 82 }}>
                      {day.label}
                    </span>
                    {isToday && (
                      <span className="badge badge-blue" style={{ fontSize: 10.5, padding: '1px 7px' }}>Heute</span>
                    )}
                    {avail ? (
                      <span className={`badge ${meta.badge}`}>
                        {meta.label}
                        {avail.status === 'limited' && avail.start_time && avail.end_time
                          ? ` (${avail.start_time.slice(0, 5)}–${avail.end_time.slice(0, 5)})`
                          : ''}
                      </span>
                    ) : (
                      <span style={{ fontSize: 12, color: '#94a3b8' }}>Keine Angabe</span>
                    )}
                  </div>
                  <span style={{ fontSize: 12, color: '#64748b' }}>
                    {avail?.note && <span style={{ marginRight: 8 }}>💬 {avail.note}</span>}
                    {isOpen ? '▲' : '✏️'}
                  </span>
                </div>

                {isOpen && (
                  <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid #e2e8f0' }}>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                      {Object.entries(STATUS_META).map(([key, m]) => (
                        <button
                          key={key}
                          type="button"
                          className={`btn btn-sm ${form.status === key ? 'btn-primary' : 'btn-outline'}`}
                          onClick={() => setForm((f) => ({ ...f, status: key }))}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {form.status === 'limited' && (
                      <div className="form-grid-2" style={{ marginBottom: 10 }}>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">Verfügbar ab</label>
                          <input
                            className="form-input"
                            type="time"
                            value={form.start_time}
                            onChange={(e) => setForm((f) => ({ ...f, start_time: e.target.value }))}
                          />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label">Verfügbar bis</label>
                          <input
                            className="form-input"
                            type="time"
                            value={form.end_time}
                            onChange={(e) => setForm((f) => ({ ...f, end_time: e.target.value }))}
                          />
                        </div>
                      </div>
                    )}

                    <div className="form-group" style={{ marginBottom: 10 }}>
                      <label className="form-label">Kurze Notiz (optional)</label>
                      <input
                        className="form-input"
                        type="text"
                        maxLength={200}
                        placeholder="z.B. Erst ab 12 Uhr, Arzttermin..."
                        value={form.note}
                        onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
                      />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                      <div>
                        {avail && (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            disabled={saving}
                            onClick={() => handleReset(day.date)}
                          >
                            Zurücksetzen
                          </button>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditingDate(null)}>
                          Abbrechen
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={saving}
                          onClick={() => handleSave(day.date)}
                        >
                          {saving ? '…' : '💾 Speichern'}
                        </button>
                      </div>
                    </div>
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
