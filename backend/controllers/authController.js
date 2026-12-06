const jwt = require('jsonwebtoken');
const User = require('../models/User');

// JWT-Token erstellen
const signToken = (user) => {
  return jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
  );
};

// POST /api/auth/login
const login = async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ message: 'Benutzername und Passwort sind erforderlich.' });
    }

    const user = await User.findByUsername(username.trim().toLowerCase());
    if (!user) {
      return res.status(401).json({ message: 'Benutzername oder Passwort ist falsch.' });
    }

    if (!user.is_active) {
      return res.status(403).json({ message: 'Ihr Konto wurde deaktiviert. Bitte wenden Sie sich an den Administrator.' });
    }

    const isMatch = await User.verifyPassword(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Benutzername oder Passwort ist falsch.' });
    }

    const token = signToken(user);

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        username: user.username,
        role: user.role,
        employment_type: user.employment_type,
        weekly_hours: user.weekly_hours,
        hour_balance: user.hour_balance,
      },
    });
  } catch (err) {
    console.error('Anmeldefehler:', err);
    res.status(500).json({ message: 'Interner Serverfehler.' });
  }
};

// GET /api/auth/me — Aktuelle Benutzerdaten abrufen
const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user || !user.is_active) {
      return res.status(401).json({ message: 'Benutzer nicht aktiv oder nicht gefunden.' });
    }
    res.json(user);
  } catch (err) {
    res.status(500).json({ message: 'Interner Serverfehler.' });
  }
};

module.exports = { login, getMe };
