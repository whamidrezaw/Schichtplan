import LoginForm from '../components/Auth/LoginForm';

export default function LoginPage() {
  return (
    <div style={styles.page}>
      <div style={styles.box}>
        <div style={styles.header}>
          <div style={styles.icon}>📅</div>
          <h1 style={styles.title}>Schichtplan</h1>
          <p style={styles.subtitle}>Bitte einloggen</p>
        </div>

        <LoginForm />
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
    padding: 16,
  },
  box: {
    background: '#fff',
    borderRadius: 12,
    boxShadow: '0 4px 24px rgba(0,0,0,0.1)',
    padding: '36px 32px',
    width: '100%',
    maxWidth: 380,
  },
  header: { textAlign: 'center', marginBottom: 28 },
  icon: { fontSize: 40, marginBottom: 8 },
  title: { fontSize: 24, fontWeight: 700, color: '#1f2937', marginBottom: 4 },
  subtitle: { fontSize: 14, color: '#6b7280' },
};
