const Availability = require('../models/Availability');

// GET /api/availability/month?year=2026&month=12
const getByMonth = async (req, res) => {
  try {
    const year = parseInt(req.query.year, 10) || new Date().getFullYear();
    const month = parseInt(req.query.month, 10) || new Date().getMonth() + 1;
    const userId = req.user.role === 'admin' ? null : req.user.id;
    const availabilities = await Availability.findByMonth(year, month, userId);
    res.json({ year, month, availabilities });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// PUT /api/availability — Verfügbarkeit für einen Tag speichern/aktualisieren
const upsertAvailability = async (req, res) => {
  try {
    const { avail_date, status, start_time, end_time, note } = req.body;
    const normDate = String(avail_date).slice(0, 10);

    let st = null;
    let et = null;
    if (status === 'limited') {
      if (start_time && end_time) {
        if (String(start_time).slice(0, 5) === String(end_time).slice(0, 5)) {
          return res.status(400).json({ message: 'Start- und Endzeit dürfen nicht identisch sein.' });
        }
        st = String(start_time).length === 5 ? `${start_time}:00` : String(start_time);
        et = String(end_time).length === 5 ? `${end_time}:00` : String(end_time);
      }
    }

    await Availability.upsert({
      user_id: req.user.id,
      avail_date: normDate,
      status,
      start_time: st,
      end_time: et,
      note: note?.trim() || null,
    });

    res.json({ message: 'Verfügbarkeit gespeichert.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// DELETE /api/availability/:date — Eintrag für einen Tag entfernen
const deleteAvailability = async (req, res) => {
  try {
    const dateStr = String(req.params.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return res.status(400).json({ message: 'Ungültiges Datum.' });
    }
    await Availability.remove(req.user.id, dateStr);
    res.json({ message: 'Verfügbarkeit zurückgesetzt.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

module.exports = { getByMonth, upsertAvailability, deleteAvailability };
