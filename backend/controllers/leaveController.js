const LeaveRequest = require('../models/LeaveRequest');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');

// GET /api/leaves
const getLeaves = async (req, res) => {
  try {
    if (req.user.role === 'admin') {
      const leaves = await LeaveRequest.findAll({ status: req.query.status });
      return res.json(leaves);
    }
    const leaves = await LeaveRequest.findByUser(req.user.id);
    res.json(leaves);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// GET /api/leaves/month?year=2026&month=5 — Genehmigte Abwesenheiten für Kalender
const getApprovedByMonth = async (req, res) => {
  try {
    const year = parseInt(req.query.year, 10) || new Date().getFullYear();
    const month = parseInt(req.query.month, 10) || new Date().getMonth() + 1;
    const start = `${year}-${String(month).padStart(2, '0')}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const end = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    const leaves = await LeaveRequest.findApprovedByDateRange(start, end);
    res.json({ year, month, leaves });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// POST /api/leaves — Neuen Urlaubs-/Krankheitsantrag stellen
const createLeave = async (req, res) => {
  try {
    const { type, start_date, end_date, reason } = req.body;
    const validTypes = ['urlaub', 'krank', 'sonderurlaub'];

    if (!start_date || !end_date) {
      return res.status(400).json({ message: 'Start- und Enddatum sind erforderlich.' });
    }
    if (start_date > end_date) {
      return res.status(400).json({ message: 'Enddatum muss nach oder am Startdatum liegen.' });
    }
    if (type && !validTypes.includes(type)) {
      return res.status(400).json({ message: 'Ungültiger Abwesenheitstyp.' });
    }

    const id = await LeaveRequest.create({
      user_id: req.user.id,
      type: type || 'urlaub',
      start_date: String(start_date).slice(0, 10),
      end_date: String(end_date).slice(0, 10),
      reason: reason?.trim() || null,
    });
    res.status(201).json({ message: 'Antrag wurde eingereicht.', id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// PUT /api/leaves/:id/status — Genehmigen / Ablehnen (nur Admin)
const reviewLeave = async (req, res) => {
  try {
    const { status, admin_comment } = req.body;
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ message: 'Ungültiger Status.' });
    }
    const existing = await LeaveRequest.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: 'Antrag nicht gefunden.' });

    await LeaveRequest.updateStatus(req.params.id, {
      status,
      admin_comment: admin_comment?.trim() || null,
      reviewed_by: req.user.id,
    });

    const isApproved = status === 'approved';
    await AuditLog.log({
      actor_id: req.user.id,
      actor_name: req.user.username || 'Admin',
      action: isApproved ? 'LEAVE_APPROVED' : 'LEAVE_REJECTED',
      entity_type: 'leave',
      entity_id: existing.id,
      details: {
        employee: existing.user_name,
        type: existing.type,
        start_date: String(existing.start_date).slice(0, 10),
        end_date: String(existing.end_date).slice(0, 10),
        comment: admin_comment?.trim() || null,
      },
    });

    await Notification.create({
      user_id: existing.user_id,
      title: isApproved ? '✅ Urlaubsantrag genehmigt' : '❌ Urlaubsantrag abgelehnt',
      message: `Dein Antrag (${String(existing.start_date).slice(0, 10)} bis ${String(existing.end_date).slice(0, 10)}) wurde ${isApproved ? 'genehmigt' : 'abgelehnt'}.${admin_comment ? ` Kommentar: ${admin_comment.trim()}` : ''}`,
      type: 'leave',
    });

    res.json({
      message: isApproved ? 'Antrag genehmigt.' : 'Antrag abgelehnt.',
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// DELETE /api/leaves/:id — Zurückziehen / Löschen
const deleteLeave = async (req, res) => {
  try {
    const existing = await LeaveRequest.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: 'Antrag nicht gefunden.' });

    if (req.user.role !== 'admin') {
      if (existing.user_id !== req.user.id) {
        return res.status(403).json({ message: 'Zugriff verweigert.' });
      }
      if (existing.status !== 'pending') {
        return res.status(400).json({ message: 'Bereits bearbeitete Anträge können nicht storniert werden.' });
      }
    }

    await LeaveRequest.delete(req.params.id);

    if (req.user.role === 'admin') {
      await AuditLog.log({
        actor_id: req.user.id,
        actor_name: req.user.username || 'Admin',
        action: 'LEAVE_DELETED',
        entity_type: 'leave',
        entity_id: existing.id,
        details: {
          employee: existing.user_name,
          type: existing.type,
          status: existing.status,
          start_date: String(existing.start_date).slice(0, 10),
          end_date: String(existing.end_date).slice(0, 10),
        },
      });
    }

    res.json({ message: 'Antrag gelöscht.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

module.exports = { getLeaves, getApprovedByMonth, createLeave, reviewLeave, deleteLeave };
