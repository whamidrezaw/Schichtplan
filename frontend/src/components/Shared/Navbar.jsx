import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { notificationsAPI } from '../../services/api';

const baseUrl = import.meta.env.BASE_URL || '/';
const APP_NAME = import.meta.env.VITE_APP_NAME || 'Schichtplan';

export default function Navbar({ title }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifPerm, setNotifPerm] = useState(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const panelRef = useRef(null);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const { data } = await notificationsAPI.getAll();
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // Ignorieren bei Offline/Netzwerkfehler
    }
  }, [user]);

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 60000);
    return () => clearInterval(timer);
  }, [loadNotifications]);

  useEffect(() => {
    const onClickOutside = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [open]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleMarkRead = async (id) => {
    try {
      await notificationsAPI.markRead(id);
      setNotifications((list) => list.map((n) => (n.id === id ? { ...n, is_read: 1 } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignorieren
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationsAPI.markAllRead();
      setNotifications((list) => list.map((n) => ({ ...n, is_read: 1 })));
      setUnreadCount(0);
    } catch {
      // ignorieren
    }
  };

  const enableBrowserNotifications = async () => {
    if (!('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotifPerm(perm);
      if (perm === 'granted') {
        new Notification(APP_NAME, {
          body: 'Browser-Mitteilungen sind jetzt aktiviert.',
          icon: `${baseUrl}favicon.svg`,
        });
      }
    } catch {
      // ignorieren
    }
  };

  return (
    <nav style={styles.nav} className="no-print">
      <div className="page-wrap" style={styles.inner}>
        <div style={styles.left}>
          <span style={styles.logo}>📅</span>
          <span style={styles.title}>{title || APP_NAME}</span>
        </div>
        <div style={styles.right}>
          <span style={styles.userName} className="hide-mobile">{user?.name}</span>
          <span className={`badge hide-mobile ${user?.role === 'admin' ? 'badge-blue' : 'badge-gray'}`}>
            {user?.role === 'admin' ? 'Admin' : 'Mitarbeiter'}
          </span>

          {/* In-App Benachrichtigungszentrum */}
          <div style={{ position: 'relative' }} ref={panelRef}>
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                setOpen((o) => !o);
                if (!open) loadNotifications();
              }}
              aria-label="Benachrichtigungen öffnen"
              title="Benachrichtigungen"
              style={{ position: 'relative' }}
            >
              🔔
              {unreadCount > 0 && (
                <span style={styles.badgeCount}>{unreadCount > 9 ? '9+' : unreadCount}</span>
              )}
            </button>

            {open && (
              <div className="notif-dropdown" role="region" aria-label="Benachrichtigungen">
                <div style={styles.dropHead}>
                  <strong style={{ fontSize: 13, color: '#1e293b' }}>
                    Benachrichtigungen {unreadCount > 0 ? `(${unreadCount})` : ''}
                  </strong>
                  {unreadCount > 0 && (
                    <button
                      onClick={handleMarkAllRead}
                      style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                    >
                      Alle gelesen
                    </button>
                  )}
                </div>

                {notifPerm === 'default' && (
                  <div style={{ padding: '8px 12px', background: '#eff6ff', borderBottom: '1px solid #dbeafe', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 11, color: '#1e40af' }}>Browser-Mitteilungen aktivieren?</span>
                    <button className="btn btn-primary btn-sm" style={{ padding: '3px 8px', minHeight: 26, fontSize: 11 }} onClick={enableBrowserNotifications}>
                      Aktivieren
                    </button>
                  </div>
                )}

                <div style={{ maxHeight: 320, overflowY: 'auto' }}>
                  {notifications.length === 0 ? (
                    <div style={{ padding: '24px 12px', textAlign: 'center', color: '#94a3b8', fontSize: 12 }}>
                      Keine Benachrichtigungen vorhanden.
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={() => !n.is_read && handleMarkRead(n.id)}
                        style={{
                          padding: '10px 12px',
                          borderBottom: '1px solid #f1f5f9',
                          background: n.is_read ? '#fff' : '#eff6ff',
                          cursor: n.is_read ? 'default' : 'pointer',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'center' }}>
                          <span style={{ fontSize: 12, fontWeight: 700, color: '#1e293b' }}>{n.title}</span>
                          {!n.is_read && <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#2563eb', flexShrink: 0 }} />}
                        </div>
                        <div style={{ fontSize: 12, color: '#475569', marginTop: 3, lineHeight: 1.35 }}>{n.message}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <button className="btn btn-outline btn-sm" onClick={handleLogout}>
            Abmelden
          </button>
        </div>
      </div>
    </nav>
  );
}

const styles = {
  nav: {
    background: '#fff',
    borderBottom: '1px solid #e2e8f0',
    padding: '10px 0',
    position: 'sticky',
    top: 0,
    zIndex: 100,
    boxShadow: '0 1px 2px rgba(15,23,42,0.04)',
  },
  inner: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  left: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 },
  right: { display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 },
  logo: { fontSize: 20, flexShrink: 0 },
  title: {
    fontSize: 16,
    fontWeight: 700,
    color: '#1e293b',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  userName: { fontSize: 14, color: '#475569', fontWeight: 500 },
  badgeCount: {
    position: 'absolute',
    top: -5,
    right: -5,
    background: '#ef4444',
    color: '#fff',
    borderRadius: 99,
    minWidth: 17,
    height: 17,
    fontSize: 10,
    fontWeight: 700,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '0 4px',
  },
  dropHead: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '10px 12px',
    borderBottom: '1px solid #e2e8f0',
    background: '#f8fafc',
  },
};
