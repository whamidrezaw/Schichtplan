require('dotenv').config();
const crypto = require('crypto');
const { pool } = require('../config/database');
const User = require('../models/User');

const run = async () => {
  const name = process.argv[2] || 'Administrator';
  const username = (process.argv[3] || 'admin').trim().toLowerCase();
  let password = process.argv[4];
  let generated = false;

  if (password) {
    if (password.length < 10) {
      console.error('❌ Passwort muss mindestens 10 Zeichen lang sein.');
      process.exit(1);
    }
  } else {
    password = crypto.randomBytes(12).toString('base64url');
    generated = true;
  }

  try {
    await User.createTable();
    await User.migrate();

    const [rows] = await pool.execute('SELECT id FROM users WHERE username = ?', [username]);
    if (rows.length > 0) {
      await User.updatePassword(rows[0].id, password);
      console.log(`✅ Admin "${username}" existiert bereits – Passwort wurde aktualisiert.`);
    } else {
      await User.create({
        name,
        username,
        password,
        role: 'admin',
        employment_type: 'vollzeit',
        weekly_hours: 40,
        email: null,
        phone: null,
        notes: 'System-Administrator',
      });
      console.log(`✅ Admin-Benutzer "${username}" erfolgreich erstellt!`);
    }

    if (generated) {
      console.log(`🔑 Generiertes Einmal-Passwort (bitte sicher speichern): ${password}`);
    }
  } catch (err) {
    console.error('❌ Fehler beim Erstellen des Admins:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
};

run();
