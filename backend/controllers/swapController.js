const ShiftSwap = require('../models/ShiftSwap');
const Shift = require('../models/Shift');
const User = require('../models/User');
const LeaveRequest = require('../models/LeaveRequest');
const Availability = require('../models/Availability');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const { calcShiftHours, findOverlappingShift } = require('../utils/hoursCalculator');
const { checkArbZG } = require('../utils/arbzgGuard');

const calcShiftMinutes = (startTime, endTime, breakMinutes = 0) =>
  Math.round(calcShiftHours(startTime, endTime, breakMinutes) * 60);

const LEAVE_LABELS = { urlaub: 'Urlaub', krank: 'Krankmeldung', sonderurlaub: 'Sonderurlaub' };

const fmtShiftBrief = (s) => ({
  id: s.id,
  shift_date: String(s.shift_date).slice(0, 10),
  start_time: String(s.start_time).slice(0, 5),
  end_time: String(s.end_time).slice(0, 5),
  break_minutes: parseInt(s.break_minutes, 10) || 0,
  net_minutes: calcShiftMinutes(s.start_time, s.end_time, s.break_minutes || 0),
  notes: s.notes || null,
});

// Vollständige Konflikt-, Tagesstatus- und ArbZG-Prüfung für einen Ersatz-Mitarbeiter
const evaluateSwapTarget = async (swap, targetUserId) => {
  const shiftDate = String(swap.shift_date).slice(0, 10);
  const candidate = {
    shift_date: shiftDate,
    start_time: swap.start_time,
    end_time: swap.end_time,
    break_minutes: parseInt(swap.break_minutes, 10) || 0,
  };

  const [targetAdjacent, targetLeave, targetAvailability] = await Promise.all([
    Shift.findAdjacentByUser(targetUserId, shiftDate),
    LeaveRequest.findApprovedForUserOnDate(targetUserId, shiftDate),
    Availability.findForUserOnDate(targetUserId, shiftDate),
  ]);

  const otherShifts = (targetAdjacent || []).filter((s) => parseInt(s.id, 10) !== parseInt(swap.shift_id, 10));
  const sameDayShifts = otherShifts.filter((s) => String(s.shift_date).slice(0, 10) === shiftDate);
  const adjacentOnlyShifts = otherShifts.filter((s) => String(s.shift_date).slice(0, 10) !== shiftDate);

  const overlap = findOverlappingShift(candidate, otherShifts, swap.shift_id);
  const arbzgViolations = checkArbZG(candidate, otherShifts, swap.shift_id);

  // Zusätzliche §3-ArbZG-Prüfung bei Mehrfachschichten am selben Tag (kumulierte Tagesarbeitszeit > 10 Std.)
  if (sameDayShifts.length > 0) {
    const candidateNet = calcShiftMinutes(candidate.start_time, candidate.end_time, candidate.break_minutes);
    const existingSameDayNet = sameDayShifts.reduce(
      (sum, s) => sum + calcShiftMinutes(s.start_time, s.end_time, s.break_minutes || 0),
      0
    );
    const combinedNet = candidateNet + existingSameDayNet;
    if (combinedNet > 600 && !arbzgViolations.some((v) => v.rule === 'ARBZG_DAILY_COMBINED_10H')) {
      arbzgViolations.push({
        rule: 'ARBZG_DAILY_COMBINED_10H',
        message: `§3 ArbZG: Gesamte Netto-Arbeitszeit an diesem Tag läge bei ${(combinedNet / 60).toFixed(1)} Std. (über dem Maximum von 10 Std./Tag).`,
      });
    }
  }

  return {
    target_user_id: targetUserId,
    is_free_on_day: sameDayShifts.length === 0 && !targetLeave,
    same_day_shifts: sameDayShifts.map(fmtShiftBrief),
    adjacent_shifts: adjacentOnlyShifts.map(fmtShiftBrief),
    leave: targetLeave
      ? {
          type: targetLeave.type,
          label: LEAVE_LABELS[targetLeave.type] || targetLeave.type,
          start_date: String(targetLeave.start_date).slice(0, 10),
          end_date: String(targetLeave.end_date).slice(0, 10),
        }
      : null,
    availability: targetAvailability
      ? {
          status: targetAvailability.status,
          start_time: targetAvailability.start_time ? String(targetAvailability.start_time).slice(0, 5) : null,
          end_time: targetAvailability.end_time ? String(targetAvailability.end_time).slice(0, 5) : null,
          note: targetAvailability.note || null,
        }
      : null,
    overlap: overlap
      ? {
          shift_date: String(overlap.shift_date).slice(0, 10),
          start_time: String(overlap.start_time).slice(0, 5),
          end_time: String(overlap.end_time).slice(0, 5),
        }
      : null,
    arbzg_violations: arbzgViolations,
    can_approve_cleanly:
      !targetLeave &&
      !overlap &&
      arbzgViolations.length === 0 &&
      targetAvailability?.status !== 'unavailable',
  };
};

// GET /api/swaps
const getSwaps = async (req, res) => {
  try {
    if (req.user.role === 'admin') {
      const swaps = await ShiftSwap.findAll({ status: req.query.status });
      const enriched = await Promise.all(
        swaps.map(async (sw) => {
          const shiftDate = String(sw.shift_date).slice(0, 10);
          const reqAdj = await Shift.findAdjacentByUser(sw.requester_id, shiftDate);
          const requesterDayShifts = (reqAdj || [])
            .filter((s) => String(s.shift_date).slice(0, 10) === shiftDate)
            .map((s) => ({
              ...fmtShiftBrief(s),
              is_swapped_shift: parseInt(s.id, 10) === parseInt(sw.shift_id, 10),
            }));

          let targetAssessment = null;
          if (sw.target_user_id && sw.status === 'pending') {
            targetAssessment = await evaluateSwapTarget(sw, sw.target_user_id);
          }

          return {
            ...sw,
            shift_net_minutes: calcShiftMinutes(sw.start_time, sw.end_time, sw.break_minutes || 0),
            requester_day_shifts: requesterDayShifts,
            target_assessment: targetAssessment,
          };
        })
      );
      return res.json(enriched);
    }
    const swaps = await ShiftSwap.findByUser(req.user.id);
    res.json(swaps);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// GET /api/swaps/:id/check?target_user_id=X — Live-Prüfung eines gewählten Ersatz-Mitarbeiters (Admin)
const checkSwapTarget = async (req, res) => {
  try {
    const targetUserId = parseInt(req.query.target_user_id, 10);
    if (!targetUserId || targetUserId < 1) {
      return res.status(400).json({ message: 'Bitte wählen Sie einen gültigen Ersatz-Mitarbeiter.' });
    }
    const swap = await ShiftSwap.findById(req.params.id);
    if (!swap) return res.status(404).json({ message: 'Tauschanfrage nicht gefunden.' });
    if (targetUserId === swap.requester_id) {
      return res.status(400).json({ message: 'Ersatz-Mitarbeiter darf nicht der Antragsteller sein.' });
    }

    const assessment = await evaluateSwapTarget(swap, targetUserId);
    res.json(assessment);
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

    const parsedTargetId = target_user_id ? parseInt(target_user_id, 10) : null;
    if (parsedTargetId && parsedTargetId === shift.user_id) {
      return res.status(400).json({ message: 'Sie können nicht mit sich selbst tauschen.' });
    }

    if (await ShiftSwap.hasPendingForShift(shift_id)) {
      return res.status(409).json({ message: 'Für diese Schicht existiert bereits eine offene Tauschanfrage.' });
    }

    const id = await ShiftSwap.create({
      shift_id,
      requester_id: shift.user_id,
      target_user_id: parsedTargetId,
      reason: reason?.trim() || null,
    });

    // Administratoren direkt im System benachrichtigen
    try {
      const allUsers = await User.findAll();
      const admins = allUsers.filter((u) => u.is_active && u.role === 'admin');
      const requester = allUsers.find((u) => u.id === shift.user_id);
      const target = parsedTargetId ? allUsers.find((u) => u.id === parsedTargetId) : null;
      const shiftDate = String(shift.shift_date).slice(0, 10);
      const [y, m, d] = shiftDate.split('-');
      const timeRange = `${String(shift.start_time).slice(0, 5)}–${String(shift.end_time).slice(0, 5)} Uhr`;
      const targetText = target ? `mit ${target.name}` : '(offener Tausch)';
      const reasonText = reason?.trim() ? ` Grund: ${reason.trim()}` : '';

      await Promise.all(
        admins.map((adm) =>
          Notification.create({
            user_id: adm.id,
            title: '🔄 Neue Schichttausch-Anfrage',
            message: `${requester?.name || 'Mitarbeiter'} möchte die Schicht am ${d}.${m}.${y} (${timeRange}) ${targetText} tauschen.${reasonText}`,
            type: 'swap',
          })
        )
      );
    } catch (notifErr) {
      console.error('Benachrichtigung an Administratoren fehlgeschlagen:', notifErr.message);
    }

    res.status(201).json({ message: 'Tauschanfrage wurde gesendet.', id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// PUT /api/swaps/:id/status — Genehmigen (mit Urlaubs-, Overlap- & ArbZG-Prüfung + ACID-Transaktion) / Ablehnen
const reviewSwap = async (req, res) => {
  try {
    const { status, target_user_id, admin_comment, force, override_arbzg } = req.body;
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

      // 3. ArbZG-Prüfung (11h Ruhezeit, max. 10h/Tag, Pflichtpausen) — mit dokumentierter Admin-Ausnahme
      const otherShifts = (targetAdjacent || []).filter((s) => parseInt(s.id, 10) !== parseInt(swap.shift_id, 10));
      const arbzgViolations = checkArbZG(
        {
          shift_date: shiftDate,
          start_time: swap.start_time,
          end_time: swap.end_time,
          break_minutes: parseInt(swap.break_minutes, 10) || 0,
        },
        otherShifts,
        swap.shift_id
      );

      const sameDayShifts = otherShifts.filter((s) => String(s.shift_date).slice(0, 10) === shiftDate);
      if (sameDayShifts.length > 0) {
        const candNet = calcShiftMinutes(swap.start_time, swap.end_time, swap.break_minutes || 0);
        const existingNet = sameDayShifts.reduce(
          (sum, s) => sum + calcShiftMinutes(s.start_time, s.end_time, s.break_minutes || 0),
          0
        );
        if (candNet + existingNet > 600) {
          arbzgViolations.push({
            rule: 'ARBZG_DAILY_COMBINED_10H',
            message: `§3 ArbZG: Gesamte Netto-Arbeitszeit an diesem Tag läge bei ${((candNet + existingNet) / 60).toFixed(1)} Std. (über dem Maximum von 10 Std./Tag).`,
          });
        }
      }

      if (arbzgViolations.length > 0 && !override_arbzg) {
        return res.status(422).json({
          message: 'Arbeitszeitgesetz-Warnung (ArbZG) für den Ersatz-Mitarbeiter erkannt. Bitte prüfen oder explizit bestätigen.',
          code: 'ARBZG_WARNING',
          violations: arbzgViolations,
        });
      }

      // 4. Verfügbarkeits-Hinweis (weiche Warnung, blockiert nicht)
      const targetAvailability = await Availability.findForUserOnDate(finalTargetId, shiftDate);
      const availabilityWarning =
        targetAvailability?.status === 'unavailable'
          ? `Hinweis: Ersatz-Mitarbeiter hat sich für den ${shiftDate} als „Nicht verfügbar“ eingetragen${targetAvailability.note ? ` (${targetAvailability.note})` : ''}.`
          : null;

      // 5. Atomare ACID-Transaktion: Schicht übertragen + Status aktualisieren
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
        is_override: arbzgViolations.length > 0 && Boolean(override_arbzg),
        details: {
          shift_id: swap.shift_id,
          shift_date: shiftDate,
          time: timeRange,
          from_user_id: swap.requester_id,
          to_user_id: finalTargetId,
          comment: admin_comment?.trim() || null,
          arbzg_violations: arbzgViolations.length > 0 ? arbzgViolations : undefined,
        },
      });

      // 6. In-App Benachrichtigungen an beide Mitarbeiter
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

      return res.json({
        message: 'Tausch genehmigt und Schicht automatisch übertragen.',
        availability_warning: availabilityWarning,
      });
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

    if (req.user.role === 'admin') {
      await AuditLog.log({
        actor_id: req.user.id,
        actor_name: req.user.username || 'Admin',
        action: 'SWAP_DELETED',
        entity_type: 'swap',
        entity_id: swap.id,
        details: {
          shift_id: swap.shift_id,
          shift_date: String(swap.shift_date).slice(0, 10),
          status: swap.status,
          requester_id: swap.requester_id,
          target_user_id: swap.target_user_id,
        },
      });
    }

    res.json({ message: 'Tauschanfrage gelöscht.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

module.exports = {
  getSwaps,
  checkSwapTarget,
  getColleagues,
  createSwap,
  reviewSwap,
  deleteSwap,
  evaluateSwapTarget,
};
