import { useState, useEffect } from 'react';
import { calendarAPI } from '../../services/api';

const baseUrl = import.meta.env.BASE_URL || '/';

export default function CalendarSyncCard() {
  const [token, setToken] = useState('');
  const [copied, setCopied] = useState(false);
  const [rotating, setRotating] = useState(false);

  useEffect(() => {
    calendarAPI
      .getToken()
      .then(({ data }) => setToken(data.token || ''))
      .catch(() => {});
  }, []);

  if (!token) return null;

  const feedUrl = `${window.location.origin}${baseUrl}api/calendar/feed/${token}.ics`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(feedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Kalender-Abo-Link kopieren:', feedUrl);
    }
  };

  const rotateToken = async () => {
    if (!window.confirm('Neuen privaten Kalender-Link erzeugen? Der bisherige Link wird ungültig.')) return;
    setRotating(true);
    try {
      const { data } = await calendarAPI.rotateToken();
      setToken(data.token || '');
    } finally {
      setRotating(false);
    }
  };

  return (
    <div className="card" style={{ marginTop: 14, padding: '14px 16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#1e293b' }}>📅 Handy-Kalender synchronisieren (.ics)</div>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
            Privater Abo-Link für Apple Kalender, Google Kalender & Outlook
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <a href={feedUrl} download="schichtplan.ics" className="btn btn-outline btn-sm" style={{ textDecoration: 'none' }}>
            📥 .ics laden
          </a>
          <button className="btn btn-primary btn-sm" onClick={copyLink}>
            {copied ? '✅ Kopiert!' : '📋 Abo-Link'}
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={rotateToken}
            disabled={rotating}
            title="Privaten Link zurücksetzen"
          >
            🔄
          </button>
        </div>
      </div>
    </div>
  );
}
