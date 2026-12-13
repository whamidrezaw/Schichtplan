const { env, validateEnv } = require('./config/env');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { pool, testConnection } = require('./config/database');
const { logger, requestLogger } = require('./utils/logger');
const User = require('./models/User');
const Shift = require('./models/Shift');
const LeaveRequest = require('./models/LeaveRequest');
const ShiftSwap = require('./models/ShiftSwap');
const Notification = require('./models/Notification');
const AuditLog = require('./models/AuditLog');
const Availability = require('./models/Availability');

validateEnv();

const app = express();
app.set('trust proxy', 1);

app.use(helmet());
app.use(cors({ origin: env.frontendUrl, credentials: true }));
app.use(express.json({ limit: '100kb' }));
app.use(requestLogger);

// ── Rate Limiter: großzügig für normale Nutzung ──
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Zu viele Anfragen. Bitte warten.' },
});
app.use('/api/', limiter);

// Login: etwas enger, aber nicht zu eng
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { message: 'Zu viele Anmeldeversuche. Bitte 15 Minuten warten.' },
});
app.use('/api/auth/login', loginLimiter);

app.use('/api/auth',          require('./routes/auth'));
app.use('/api/users',         require('./routes/users'));
app.use('/api/shifts',        require('./routes/shifts'));
app.use('/api/leaves',        require('./routes/leaves'));
app.use('/api/swaps',         require('./routes/swaps'));
app.use('/api/reports',       require('./routes/reports'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/audit',         require('./routes/audit'));
app.use('/api/calendar',      require('./routes/calendar'));
app.use('/api/availability',  require('./routes/availability'));

const healthCheck = async (req, res) => {
  try {
    await pool.execute('SELECT 1');
    res.json({ status: 'ok', db: 'up', time: new Date() });
  } catch (err) {
    res.status(503).json({ status: 'error', db: 'down', time: new Date() });
  }
};

app.get('/api/health', healthCheck);
app.use((req, res) => res.status(404).json({ message: 'Route nicht gefunden.' }));
app.use((err, req, res, next) => {
  logger.error('unhandled_error', { requestId: req.requestId, message: err.message });
  res.status(500).json({ message: 'Interner Serverfehler.' });
});

const PORT = env.port;
let server;

const start = async () => {
  await testConnection();
  await User.createTable();
  await Shift.createTable();
  await LeaveRequest.createTable();
  await ShiftSwap.createTable();
  await Notification.createTable();
  await AuditLog.createTable();
  await Availability.createTable();
  await User.migrate();
  console.log('✅ Datenbank bereit');
  server = app.listen(PORT, () => console.log(`🚀 Server läuft auf Port ${PORT}`));
};

// Sauberes Herunterfahren bei SIGTERM / SIGINT (systemd / Docker)
const gracefulShutdown = (signal) => {
  console.log(`🛑 ${signal} empfangen – fahre Server sauber herunter...`);
  const forceTimer = setTimeout(() => {
    console.error('⏱️ Shutdown-Timeout erreicht – beende Prozess.');
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  const closeDb = async () => {
    try {
      await pool.end();
      console.log('✅ Datenbank-Pool geschlossen.');
    } catch (err) {
      console.error('Fehler beim Schließen des DB-Pools:', err.message);
    } finally {
      process.exit(0);
    }
  };

  if (server) {
    server.close(closeDb);
  } else {
    closeDb();
  }
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

if (require.main === module) {
  start();
}

module.exports = { app, healthCheck };
