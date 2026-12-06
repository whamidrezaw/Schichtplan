const User = require('../models/User');
const Shift = require('../models/Shift');
const { generateIcs } = require('../utils/icsGenerator');

const fmtLocal = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// GET /api/calendar/token — Eigenen geheimen Kalender-Token abrufen (bei Bedarf erzeugen)
const getMyCalendarToken = async (req, res) => {
  try {
    const token = await User.ensureCalendarToken(req.user.id);
    res.json({
      token,
      feedPath: `/api/calendar/feed/${token}.ics`,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// POST /api/calendar/token/rotate — Token neu generieren (alter Link wird sofort ungültig)
const rotateMyCalendarToken = async (req, res) => {
  try {
    const token = await User.rotateCalendarToken(req.user.id);
    res.json({
      message: 'Kalender-Link wurde erfolgreich zurückgesetzt.',
      token,
      feedPath: `/api/calendar/feed/${token}.ics`,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// GET /api/calendar/feed/:token.ics — Öffentlicher Token-geschützter iCal-Feed
const getCalendarFeed = async (req, res) => {
  try {
    const rawToken = String(req.params.token || '').replace(/\.ics$/i, '');
    if (!/^[a-f0-9]{48}$/i.test(rawToken)) {
      return res.status(404).type('text/plain').send('Kalender-Feed nicht gefunden.');
    }

    const user = await User.findByCalendarToken(rawToken);
    if (!user || !user.is_active) {
      return res.status(404).type('text/plain').send('Kalender-Feed nicht gefunden.');
    }

    const now = new Date();
    const start = fmtLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30));
    const end = fmtLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 180));
    const shifts = await Shift.findByUserAndDateRange(user.id, start, end);

    const ics = generateIcs(user.name, shifts);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline; filename="schichtplan.ics"');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.send(ics);
  } catch (err) {
    console.error(err);
    res.status(500).type('text/plain').send('Serverfehler.');
  }
};

module.exports = { getMyCalendarToken, rotateMyCalendarToken, getCalendarFeed };
