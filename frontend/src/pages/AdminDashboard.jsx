import { useState, useEffect, useCallback } from 'react';
import { usersAPI, shiftsAPI, reportsAPI } from '../services/api';
import Navbar from '../components/Shared/Navbar';
import PwaBanner from '../components/Shared/PwaBanner';
import ShiftCalendar from '../components/Admin/ShiftCalendar';
import UserList from '../components/Admin/UserList';
import HoursWarning from '../components/Admin/HoursWarning';
import RequestsPanel from '../components/Admin/RequestsPanel';
import ReportsDashboard from '../components/Admin/ReportsDashboard';
import AuditLogPanel from '../components/Admin/AuditLogPanel';
import LoadingSpinner from '../components/Shared/LoadingSpinner';
import { DE_MONTHS } from '../utils/dateUtils';

// Aktuelle Woche wenn laufender Monat, sonst erster Montag im ausgewählten Monat
const getTargetWeekMonday = (y, m) => {
  const now = new Date();
  const isCurrentMonth = now.getFullYear() === y && now.getMonth() + 1 === m;
  let d;
  if (isCurrentMonth) {
    const day = now.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  } else {
    d = new Date(y, m - 1, 1);
    const day = d.getDay();
    const diffToMon = day === 1 ? 0 : day === 0 ? 1 : 8 - day;
    d.setDate(d.getDate() + diffToMon);
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const TABS = [
  { id: 0, label: '📅 Schichtplan' },
  { id: 1, label: '📋 Anträge' },
  { id: 2, label: '📊 Statistik' },
  { id: 3, label: '👥 Mitarbeiter' },
  { id: 4, label: '📜 Verlauf' },
];

export default function AdminDashboard() {
  const now = new Date();
  const [tab, setTab] = useState(0);
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [users, setUsers] = useState([]);
  const [summary, setSummary] = useState([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [notifying, setNotifying] = useState(false);
  const [notifyMsg, setNotifyMsg] = useState('');
  const [copying, setCopying] = useState(false);
  const [copyMsg, setCopyMsg] = useState('');
  const [calKey, setCalKey] = useState(0);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [usersLoading, setUL] = useState(true);

  const fetchUsers = useCallback(async () => {
    setUL(true);
    try {
      const [ur, sr, pr] = await Promise.all([
        usersAPI.getAll(),
        shiftsAPI.hoursSummary(getTargetWeekMonday(year, month)),
        reportsAPI.getPendingCount(),
      ]);
      setUsers(ur.data);
      setSummary(sr.data.summary || []);
      setPendingCount(pr.data?.total || 0);
    } catch (e) {
      console.error(e);
    }
    setUL(false);
  }, [year, month]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const prevM = () => {
    if (month === 1) {
      setYear((y) => y - 1);
      setMonth(12);
    } else setMonth((m) => m - 1);
  };
  const nextM = () => {
    if (month === 12) {
      setYear((y) => y + 1);
      setMonth(1);
    } else setMonth((m) => m + 1);
  };

  const jumpToCurrentWeek = () => {
    const today = new Date();
    setYear(today.getFullYear());
    setMonth(today.getMonth() + 1);
    setFocusTrigger((f) => f + 1);
  };

  const handleNotify = async () => {
    setNotifying(true);
    setNotifyMsg('');
    try {
      const { data } = await shiftsAPI.notifyAll({ year, month });
      setNotifyMsg(data.message);
    } catch {
      setNotifyMsg('Fehler beim Senden.');
    }
    setNotifying(false);
  };

  const handleCopyWeek = async () => {
    const targetWeek = getTargetWeekMonday(year, month);
    setCopying(true);
    setCopyMsg('');
    try {
      const { data } = await shiftsAPI.copyWeek({ targetWeek });
      setCopyMsg(data.message);
      setCalKey((k) => k + 1);
      await fetchUsers();
    } catch (err) {
      setCopyMsg(err.response?.data?.message || 'Fehler beim Kopieren.');
    } finally {
      setCopying(false);
    }
  };

  const exceeded = summary.filter((s) => s.exceeded);

  return (
    <div style={{ minHeight: '100vh', background: '#f1f5f9' }}>
      <Navbar title="Admin – Schichtplan" />
      <div style={{ padding: '12px 10px', maxWidth: '100%' }}>
        <PwaBanner />
        {/* Tabs */}
        <div
          style={{
            display: 'flex',
            gap: 4,
            marginBottom: 12,
            background: '#e2e8f0',
            borderRadius: 10,
            padding: 4,
            maxWidth: 780,
            flexWrap: 'wrap',
          }}
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              style={{
                flex: 1,
                minWidth: 120,
                padding: '7px 10px',
                border: 'none',
                borderRadius: 8,
                fontWeight: 600,
                fontSize: 13,
                cursor: 'pointer',
                transition: 'all 0.15s',
                background: tab === t.id ? '#fff' : 'transparent',
                color: tab === t.id ? '#1e293b' : '#64748b',
                boxShadow: tab === t.id ? '0 1px 4px rgba(0,0,0,0.1)' : 'none',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              {t.label}
              {t.id === 1 && pendingCount > 0 && (
                <span
                  style={{
                    background: '#ef4444',
                    color: '#fff',
                    borderRadius: 99,
                    padding: '1px 7px',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  {pendingCount}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Monats-Navigation für Schichtplan & Statistik */}
        {(tab === 0 || tab === 2) && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: '#fff',
              borderRadius: 12,
              padding: '10px 14px',
              marginBottom: 10,
              boxShadow: '0 1px 4px rgba(0,0,0,0.07)',
              flexWrap: 'wrap',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-outline btn-sm" onClick={prevM}>
                ← Vormonat
              </button>
              <div style={{ textAlign: 'center', minWidth: 120 }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#1e293b' }}>{DE_MONTHS[month - 1]}</div>
                <div style={{ fontSize: 12, color: '#64748b' }}>{year}</div>
              </div>
              <button className="btn btn-outline btn-sm" onClick={nextM}>
                Nächster →
              </button>
              <button
                className="btn btn-outline btn-sm"
                onClick={jumpToCurrentWeek}
                style={{ borderColor: '#93c5fd', color: '#1d4ed8', background: '#eff6ff' }}
                title="Zur aktuellen Woche springen"
              >
                📍 Aktuelle Woche
              </button>
            </div>
            {tab === 0 && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {notifyMsg && <span style={{ fontSize: 12, color: '#059669', fontWeight: 500 }}>✅ {notifyMsg}</span>}
                <button
                  className="btn btn-outline btn-sm"
                  onClick={handleCopyWeek}
                  disabled={copying}
                  title="Schichten der Vorwoche in die aktuelle/erste Woche dieses Monats kopieren"
                >
                  {copying ? 'Kopiere…' : '📋 Vorwoche kopieren'}
                </button>
                <button className="btn btn-primary btn-sm" onClick={handleNotify} disabled={notifying}>
                  {notifying ? 'Senden…' : '🔔 Monatsplan melden'}
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 0 && copyMsg && (
          <div className="alert alert-success" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <span>📋 {copyMsg}</span>
            <button onClick={() => setCopyMsg('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#15803d', fontWeight: 700 }}>✕</button>
          </div>
        )}

        {tab === 0 && (
          <>
            {exceeded.length > 0 && <HoursWarning summary={summary} />}

            {usersLoading ? (
              <LoadingSpinner />
            ) : (
              <div
                style={{
                  background: '#fff',
                  borderRadius: 12,
                  padding: '12px 8px',
                  boxShadow: '0 1px 4px rgba(0,0,0,0.07)',
                }}
              >
                <ShiftCalendar key={calKey} users={users} year={year} month={month} summary={summary} focusTrigger={focusTrigger} onRefresh={fetchUsers} />
              </div>
            )}
          </>
        )}

        {tab === 1 && <RequestsPanel users={users} onChanged={fetchUsers} />}

        {tab === 2 && <ReportsDashboard year={year} month={month} />}

        {tab === 3 && (usersLoading ? <LoadingSpinner /> : <UserList users={users} onRefresh={fetchUsers} />)}

        {tab === 4 && <AuditLogPanel />}
      </div>
    </div>
  );
}
