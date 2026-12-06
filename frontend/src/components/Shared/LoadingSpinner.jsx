export default function LoadingSpinner({ text = 'Laden...' }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '48px 0', gap: 12 }}>
      <div style={{
        width: 36, height: 36, borderRadius: '50%',
        border: '3px solid #e5e7eb',
        borderTopColor: '#2563eb',
        animation: 'spin 0.7s linear infinite',
      }} />
      <span style={{ color: '#9ca3af', fontSize: 14 }}>{text}</span>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
