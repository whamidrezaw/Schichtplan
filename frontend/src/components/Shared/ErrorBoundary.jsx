import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('UI ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: '#f1f5f9',
            padding: 16,
          }}
        >
          <div className="card" style={{ maxWidth: 420, textAlign: 'center', padding: '28px 24px' }}>
            <div style={{ fontSize: 36, marginBottom: 10 }}>⚠️</div>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#1e293b', marginBottom: 8 }}>
              Ein unerwarteter Fehler ist aufgetreten
            </h2>
            <p style={{ fontSize: 13, color: '#64748b', marginBottom: 18 }}>
              Bitte laden Sie die Seite neu. Ihre gespeicherten Daten bleiben unverändert erhalten.
            </p>
            <button className="btn btn-primary" onClick={() => window.location.reload()}>
              🔄 Seite neu laden
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
