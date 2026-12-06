import { useState, useEffect } from 'react';

export default function PwaBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [dismissed, setDismissed] = useState(
    () => localStorage.getItem('pwa_banner_dismissed') === '1'
  );

  useEffect(() => {
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    if (isStandalone || dismissed) return;

    const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
    if (isIos) {
      setShowIosHint(true);
    }

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, [dismissed]);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  const dismiss = () => {
    localStorage.setItem('pwa_banner_dismissed', '1');
    setDismissed(true);
  };

  if (dismissed || (!deferredPrompt && !showIosHint)) return null;

  return (
    <div className="pwa-banner no-print" role="region" aria-label="App installieren">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
        <span style={{ fontSize: 20, flexShrink: 0 }}>📲</span>
        <div style={{ fontSize: 13, lineHeight: 1.35 }}>
          <strong style={{ color: '#1e3a8a', display: 'block' }}>Schichtplan als App installieren</strong>
          <span style={{ color: '#475569', fontSize: 12 }}>
            {showIosHint
              ? 'In Safari auf Teilen tippen → „Zum Home-Bildschirm“ wählen.'
              : 'Direkt vom Startbildschirm öffnen – schneller Zugriff auf dem Smartphone.'}
          </span>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        {deferredPrompt && (
          <button className="btn btn-primary btn-sm" onClick={handleInstall}>
            Installieren
          </button>
        )}
        <button
          className="btn btn-outline btn-sm"
          onClick={dismiss}
          aria-label="Hinweis schließen"
          title="Schließen"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
