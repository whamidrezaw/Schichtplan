import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { shiftsAPI } from '../services/api';
import Navbar from '../components/Shared/Navbar';
import PwaBanner from '../components/Shared/PwaBanner';
import NextShift from '../components/Employee/NextShift';
import MyWeek from '../components/Employee/MyWeek';
import EmployeeRequests from '../components/Employee/EmployeeRequests';
import AvailabilityPanel from '../components/Employee/AvailabilityPanel';
import CalendarSyncCard from '../components/Employee/CalendarSyncCard';
import LoadingSpinner from '../components/Shared/LoadingSpinner';

const getMonday = (offset = 0) => {
  const d = new Date();
  const day = d.getDay();
  const diff = (day === 0 ? -6 : 1 - day) + offset * 7;
  d.setDate(d.getDate() + diff);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
};

const fmtDate = (s) => {
  if (!s) return '';
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`;
};

const wkLabel = (o) => (o === 0 ? 'Diese Woche' : o === 1 ? 'Nächste Woche' : o === 2 ? 'Übernächste Woche' : `In ${o} Wochen`);

const TABS = [
  { id: 0, label: '📅 Mein Plan' },
  { id: 1, label: '🟢 Verfügbarkeit' },
  { id: 2, label: '🏖️ Urlaub & Frei' },
  { id: 3, label: '🔄 Schichttausch' },
];

export default function EmployeeDashboard() {
  const { user } = useAuth();
  const [tab, setTab] = useState(0);
  const [wo, setWo] = useState(0); // weekOffset: 0..3 only
  const [shifts, setShifts] = useState([]);
  const [wk, setWk] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchShifts = async () => {
    setLoading(true);
    setError('');
    try {
      const week = getMonday(wo);
      const { data } = await shiftsAPI.getByWeek(week);
      setShifts((data.shifts || []).map((s) => ({ ...s, shift_date: String(s.shift_date).slice(0, 10) })));
      setWk({ start: String(data.weekStart).slice(0, 10), end: String(data.weekEnd).slice(0, 10) });
    } catch {
      setError('Fehler beim Laden.');
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchShifts();
  }, [wo]);

  const EMP = { minijob: 'Minijob', teilzeit: 'Teilzeit', vollzeit: 'Vollzeit' };

  return (
    <div style={{ minHeight: '100vh', background: '#f1f5f9' }}>
      <Navbar title="Mein Schichtplan" />
      <div style={{ maxWidth: 680, margin: '0 auto', padding: '16px 14px' }}>
        <PwaBanner />
        {/* Begrüßung */}
        <div
          style={{
            background: 'linear-gradient(135deg,#1e40af,#3b82f6)',
            borderRadius: 14,
            padding: '18px 20px',
            marginBottom: 14,
            color: '#fff',
            boxShadow: '0 4px 16px rgba(37,99,235,0.3)',
          }}
        >
          <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 6 }}>Hallo, {user?.name} 👋</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {[EMP[user?.employment_type], `${user?.weekly_hours} Std./Woche`].map((t) => (
              <span
                key={t}
                style={{
                  background: 'rgba(255,255,255,0.2)',
                  borderRadius: 20,
                  padding: '2px 10px',
                  fontSize: 12,
                  fontWeight: 500,
                }}
              >
                {t}
              </span>
            ))}
          </div>
        </div>

        {/* Tabs */}
        <div
          style={{
            display: 'flex',
            gap: 4,
            marginBottom: 14,
            background: '#e2e8f0',
            borderRadius: 10,
            padding: 4,
            flexWrap: 'wrap',
          }}
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              style={{
                flex: '1 1 130px',
                padding: '8px 6px',
                border: 'none',
                borderRadius: 8,
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
                transition: 'all 0.15s',
                background: tab === t.id ? '#fff' : 'transparent',
                color: tab === t.id ? '#1e293b' : '#64748b',
                boxShadow: tab === t.id ? '0 1px 4px rgba(0,0,0,0.1)' : 'none',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 0 && (
          <>
            {error && <div className="alert alert-danger">{error}</div>}

            {wo === 0 && !loading && shifts.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <NextShift shifts={shifts} />
              </div>
            )}

            {/* Navigation: Aktuelle Woche immer sichtbar & anpinnt */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: '#fff',
                borderRadius: 12,
                padding: '12px 14px',
                marginBottom: 12,
                border: wo === 0 ? '1.5px solid #93c5fd' : '1px solid #e2e8f0',
                boxShadow: '0 1px 4px rgba(0,0,0,0.07)',
                gap: 8,
              }}
            >
              <button
                className="btn btn-outline btn-sm"
                onClick={() => setWo((w) => Math.max(0, w - 1))}
                disabled={wo === 0}
                style={{ opacity: wo === 0 ? 0.3 : 1 }}
              >
                ← Zurück
              </button>
              <div style={{ textAlign: 'center' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: '#1e293b' }}>{wkLabel(wo)}</span>
                  {wo === 0 && (
                    <span className="badge badge-blue" style={{ fontSize: 10.5, padding: '2px 7px' }}>
                      📍 Aktiv
                    </span>
                  )}
                </div>
                {wk.start && (
                  <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                    {fmtDate(wk.start)} – {fmtDate(wk.end)}
                  </div>
                )}
                {wo !== 0 && (
                  <button
                    onClick={() => setWo(0)}
                    style={{
                      marginTop: 4,
                      background: '#eff6ff',
                      border: '1px solid #93c5fd',
                      color: '#1d4ed8',
                      borderRadius: 99,
                      padding: '2px 10px',
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    📍 Zur aktuellen Woche
                  </button>
                )}
              </div>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => setWo((w) => Math.min(3, w + 1))}
                disabled={wo >= 3}
                style={{ opacity: wo >= 3 ? 0.3 : 1 }}
              >
                Vor →
              </button>
            </div>

            {loading ? (
              <LoadingSpinner />
            ) : shifts.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: '36px 16px', color: '#94a3b8' }}>
                <div style={{ fontSize: 36, marginBottom: 8 }}>📭</div>
                <div style={{ fontSize: 14, fontWeight: 500 }}>Keine Schichten für diese Woche.</div>
                <div style={{ fontSize: 12, marginTop: 4 }}>
                  Bitte überprüfe andere Wochen oder wende dich an deinen Vorgesetzten.
                </div>
              </div>
            ) : (
              <MyWeek shifts={shifts} weekStart={wk.start} weekEnd={wk.end} />
            )}

            <CalendarSyncCard />
          </>
        )}

        {tab === 1 && <AvailabilityPanel />}

        {tab === 2 && <EmployeeRequests mode="leaves" />}

        {tab === 3 && <EmployeeRequests mode="swaps" />}
      </div>
    </div>
  );
}
