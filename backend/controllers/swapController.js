const ShiftSwap = require('../models/ShiftSwap');
const Shift = require('../models/Shift');
const User = require('../models/User');
const LeaveRequest = require('../models/LeaveRequest');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const { findOverlappingShift } = require('../utils/hoursCalculator');

const LEAVE_LABELS = { urlaub: 'Urlaub', krank: 'Krankmeldung', sonderurlaub: 'Sonderurlaub' };

// GET /api/swaps
const getSwaps = async (req, res) => {
  try {
    if (req.user.role === 'admin') {
      const swaps = await ShiftSwap.findAll({ status: req.query.status });
      return res.json(swaps);
    }
    const swaps = await ShiftSwap.findByUser(req.user.id);
    res.json(swaps);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// GET /api/swaps/colleagues — Aktive Kollegen-Liste für Tauschauswahl
const getColleagues = async (req, res) => {
  try {
    const users = await User.findAll();
    const colleagues = users
      .filter((u) => u.is_active && u.role === 'employee' && u.id !== req.user.id)
      .map((u) => ({ id: u.id, name: u.name }));
    res.json(colleagues);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// POST /api/swaps — Schichttausch anfragen
const createSwap = async (req, res) => {
  try {
    const { shift_id, target_user_id, reason } = req.body;
    if (!shift_id) {
      return res.status(400).json({ message: 'Bitte wählen Sie eine Schicht aus.' });
    }

    const shift = await Shift.findById(shift_id);
    if (!shift) return res.status(404).json({ message: 'Schicht nicht gefunden.' });

    if (req.user.role !== 'admin' && shift.user_id !== req.user.id) {
      return res.status(403).json({ message: 'Sie können nur eigene Schichten zum Tausch anbieten.' });
    }

    if (target_user_id && parseInt(target_user_id, 10) === shift.user_id) {
      return res.status(400).json({ message: 'Sie können nicht mit sich selbst tauschen.' });
    }

    if (await ShiftSwap.hasPendingForShift(shift_id)) {
      return res.status(409).json({ message: 'Für diese Schicht existiert bereits eine offene Tauschanfrage.' });
    }

    const id = await ShiftSwap.create({
      shift_id,
      requester_id: shift.user_id,
      target_user_id: target_user_id ? parseInt(target_user_id, 10) : null,
      reason: reason?.trim() || null,
    });
    res.status(201).json({ message: 'Tauschanfrage wurde gesendet.', id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// PUT /api/swaps/:id/status — Genehmigen (mit Urlaubs- & Overlap-Prüfung + ACID-Transaktion) / Ablehnen
const reviewSwap = async (req, res) => {
  try {
    const { status, target_user_id, admin_comment, force } = req.body;
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ message: 'Ungültiger Status.' });
    }

    const swap = await ShiftSwap.findById(req.params.id);
    if (!swap) return res.status(404).json({ message: 'Tauschanfrage nicht gefunden.' });

    const finalTargetId = target_user_id ? parseInt(target_user_id, 10) : swap.target_user_id;
    const shiftDate = String(swap.shift_date).slice(0, 10);
    const timeRange = `${swap.start_time.slice(0, 5)}–${swap.end_time.slice(0, 5)}`;

    if (status === 'approved') {
      if (!finalTargetId) {
        return res.status(400).json({ message: 'Bitte wählen Sie einen Ersatz-Mitarbeiter für die Genehmigung.' });
      }
      if (finalTargetId === swap.requester_id) {
        return res.status(400).json({ message: 'Ersatz-Mitarbeiter darf nicht der Antragsteller sein.' });
      }

      // 1. Prüfen ob Ersatz-Mitarbeiter an diesem Tag genehmigten Urlaub/Krankmeldung hat
      const targetLeave = await LeaveRequest.findApprovedForUserOnDate(finalTargetId, shiftDate);
      if (targetLeave && !force) {
        return res.status(409).json({
          message: `Ersatz-Mitarbeiter hat am ${shiftDate} genehmigte Abwesenheit (${LEAVE_LABELS[targetLeave.type] || targetLeave.type}).`,
          code: 'TARGET_ON_LEAVE',
        });
      }

      // 2. Prüfen ob Ersatz-Mitarbeiter eine überschneidende Schicht hat (inkl. Nachtschichten)
      const targetAdjacent = await Shift.findAdjacentByUser(finalTargetId, shiftDate);
      const overlap = findOverlappingShift(
        { shift_date: shiftDate, start_time: swap.start_time, end_time: swap.end_time },
        targetAdjacent,
        swap.shift_id
      );
      if (overlap) {
        return res.status(409).json({
          message: `Ersatz-Mitarbeiter hat bereits eine überschneidende Schicht am ${String(overlap.shift_date).slice(0, 10)} (${overlap.start_time.slice(0, 5)}–${overlap.end_time.slice(0, 5)}).`,
          code: 'TARGET_SHIFT_OVERLAP',
        });
      }

      // 3. Atomare ACID-Transaktion: Schicht übertragen + Status aktualisieren
      await ShiftSwap.approveAndReassignTx(
        req.params.id,
        swap.shift_id,
        finalTargetId,
        admin_comment?.trim() || null,
        req.user.id
      );

      await AuditLog.log({
        actor_id: req.user.id,
        actor_name: req.user.username || 'Admin',
        action: 'SWAP_APPROVED',
        entity_type: 'swap',
        entity_id: swap.id,
        details: {
          shift_id: swap.shift_id,
          shift_date: shiftDate,
          time: timeRange,
          from_user_id: swap.requester_id,
          to_user_id: finalTargetId,
          comment: admin_comment?.trim() || null,
        },
      });

      // 4. In-App Benachrichtigungen an beide Mitarbeiter
      await Promise.all([
        Notification.create({
          user_id: swap.requester_id,
          title: '✅ Schichttausch genehmigt',
          message: `Deine Schicht am ${shiftDate} (${timeRange}) wurde erfolgreich übertragen.${admin_comment ? ` Kommentar: ${admin_comment.trim()}` : ''}`,
          type: 'swap',
        }),
        Notification.create({
          user_id: finalTargetId,
          title: '🔄 Neue Schicht übernommen',
          message: `Dir wurde die Schicht am ${shiftDate} (${timeRange}) per Schichttausch zugewiesen.`,
          type: 'swap',
        }),
      ]);

      return res.json({ message: 'Tausch genehmigt und Schicht automatisch übertragen.' });
    }

    await ShiftSwap.updateStatus(req.params.id, {
      status: 'rejected',
      target_user_id: finalTargetId,
      admin_comment: admin_comment?.trim() || null,
      reviewed_by: req.user.id,
    });

    await AuditLog.log({
      actor_id: req.user.id,
      actor_name: req.user.username || 'Admin',
      action: 'SWAP_REJECTED',
      entity_type: 'swap',
      entity_id: swap.id,
      details: {
        shift_id: swap.shift_id,
        shift_date: shiftDate,
        time: timeRange,
        requester_id: swap.requester_id,
        comment: admin_comment?.trim() || null,
      },
    });

    await Notification.create({
      user_id: swap.requester_id,
      title: '❌ Schichttausch abgelehnt',
      message: `Deine Tauschanfrage für den ${shiftDate} (${timeRange}) wurde abgelehnt.${admin_comment ? ` Kommentar: ${admin_comment.trim()}` : ''}`,
      type: 'swap',
    });

    res.json({ message: 'Tauschanfrage abgelehnt.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// DELETE /api/swaps/:id
const deleteSwap = async (req, res) => {
  try {
    const swap = await ShiftSwap.findById(req.params.id);
    if (!swap) return res.status(404).json({ message: 'Tauschanfrage nicht gefunden.' });

    if (req.user.role !== 'admin') {
      if (swap.requester_id !== req.user.id) {
        return res.status(403).json({ message: 'Zugriff verweigert.' });
      }
      if (swap.status !== 'pending') {
        return res.status(400).json({ message: 'Bereits bearbeitete Anfragen können nicht storniert werden.' });
      }
    }

    await ShiftSwap.delete(req.params.id);
    res.json({ message: 'Tauschanfrage gelöscht.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

module.exports = { getSwaps, getColleagues, createSwap, reviewSwap, deleteSwap };
