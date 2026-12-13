const Shift = require('../models/Shift');
const User = require('../models/User');
const LeaveRequest = require('../models/LeaveRequest');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const Availability = require('../models/Availability');
const { calcShiftHours, willExceedContract, findOverlappingShift, toIntervalMinutes } = require('../utils/hoursCalculator');
const { checkArbZG } = require('../utils/arbzgGuard');
const { sendShiftNotification } = require('../utils/notifications');

const DE_MONTHS = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

const LEAVE_LABELS = { urlaub: 'Urlaub', krank: 'Krankmeldung', sonderurlaub: 'Sonderurlaub' };

// Lokales Datum parsen (kein UTC-Shift)
const parseLocalDate = (dateStr) => {
  if (!dateStr) return new Date();
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
};

// Lokales Datum als YYYY-MM-DD formatieren
const fmtLocal = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const getWeekRange = (dateStr) => {
  const date = parseLocalDate(dateStr);
  const day = date.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const mon = new Date(date.getFullYear(), date.getMonth(), date.getDate() + diff);
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  return { start: fmtLocal(mon), end: fmtLocal(sun) };
};

const getMonthRange = (year, month) => {
  const y = parseInt(year, 10) || new Date().getFullYear();
  const m = parseInt(month, 10) || new Date().getMonth() + 1;
  const start = `${y}-${String(m).padStart(2, '0')}-01`;
  const lastDay = new Date(y, m, 0).getDate();
  const end = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  return { year: y, month: m, start, end };
};

// GET /api/shifts?week=YYYY-MM-DD — Wochenansicht (Employee + Admin)
const getShifts = async (req, res) => {
  try {
    const { week } = req.query;
    const { start, end } = getWeekRange(week);
    const shifts =
      req.user.role === 'admin'
        ? await Shift.findAllByWeek(start, end)
        : await Shift.findByUserAndWeek(req.user.id, start, end);
    res.json({ weekStart: start, weekEnd: end, shifts });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// GET /api/shifts/month?year=2026&month=5 — Monatsansicht
const getByMonth = async (req, res) => {
  try {
    const { year, month, start, end } = getMonthRange(req.query.year, req.query.month);
    const shifts =
      req.user.role === 'admin'
        ? await Shift.findAllByDateRange(start, end)
        : await Shift.findByUserAndDateRange(req.user.id, start, end);
    res.json({ year, month, start, end, shifts });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// POST /api/shifts
const createShift = async (req, res) => {
  try {
    const { user_id, shift_date, start_time, end_time, break_minutes, notes, arbzg_override, override_reason } = req.body;
    if (!user_id || !shift_date || !start_time || !end_time) {
      return res.status(400).json({ message: 'Pflichtfelder fehlen.' });
    }
    if (start_time.slice(0, 5) === end_time.slice(0, 5)) {
      return res.status(400).json({ message: 'Beginn und Ende dürfen nicht identisch sein.' });
    }

    const user = await User.findById(user_id);
    if (!user) return res.status(404).json({ message: 'Mitarbeiter nicht gefunden.' });

    const normDate = String(shift_date).slice(0, 10);

    // 1. Zeitüberschneidung prüfen (inkl. Nachtschichten über Mitternacht)
    const adjacentShifts = await Shift.findAdjacentByUser(user_id, normDate);
    const overlap = findOverlappingShift({ shift_date: normDate, start_time, end_time }, adjacentShifts);
    if (overlap) {
      return res.status(409).json({
        message: `Zeitüberschneidung mit bestehender Schicht am ${String(overlap.shift_date).slice(0, 10)} (${overlap.start_time.slice(0, 5)}–${overlap.end_time.slice(0, 5)}).`,
      });
    }

    // 2. Deutsches Arbeitszeitgesetz (ArbZG) prüfen — mit expliziter Admin-Ausnahme
    const arbzgViolations = checkArbZG(
      { shift_date: normDate, start_time, end_time, break_minutes: break_minutes || 0 },
      adjacentShifts
    );
    if (arbzgViolations.length > 0 && !arbzg_override) {
      return res.status(422).json({
        code: 'ARBZG_WARNING',
        message: arbzgViolations[0].message,
        violations: arbzgViolations,
      });
    }

    const warnings = [];

    // Genehmigte Abwesenheit prüfen (Warnung)
    const approvedLeave = await LeaveRequest.findApprovedForUserOnDate(user_id, normDate);
    if (approvedLeave) {
      warnings.push(
        `Hinweis: ${user.name} hat am ${normDate} genehmigte Abwesenheit (${LEAVE_LABELS[approvedLeave.type] || approvedLeave.type}).`
      );
    }

    // Mitarbeiter-Verfügbarkeit prüfen (nur weiche Warnung, kein harter Block)
    const avail = await Availability.findForUserOnDate(user_id, normDate);
    if (avail?.status === 'unavailable') {
      warnings.push(
        `Hinweis: ${user.name} hat sich am ${normDate} als „Nicht verfügbar“ gemeldet${avail.note ? ` (${avail.note})` : ''}.`
      );
    } else if (avail?.status === 'limited' && avail.start_time && avail.end_time) {
      const avStart = avail.start_time.slice(0, 5);
      const avEnd = avail.end_time.slice(0, 5);
      const shiftInt = toIntervalMinutes(normDate, start_time, end_time);
      const availInt = toIntervalMinutes(normDate, avStart, avEnd);
      if (shiftInt.start < availInt.start || shiftInt.end > availInt.end) {
        warnings.push(
          `Hinweis: ${user.name} ist am ${normDate} nur eingeschränkt verfügbar (${avStart}–${avEnd}).`
        );
      }
    }

    // Wochenstunden-Vertrag prüfen
    const { start: ws, end: we } = getWeekRange(normDate);
    const currentH = await Shift.getTotalHoursByWeek(user_id, ws, we);
    const newH = calcShiftHours(start_time, end_time, break_minutes || 0);
    if (willExceedContract(currentH, newH, user.weekly_hours)) {
      warnings.push(
        `Achtung: ${(currentH + newH).toFixed(1)}h diese Woche überschreitet Vertrag (${user.weekly_hours}h).`
      );
    }

    const id = await Shift.create({
      user_id,
      shift_date: normDate,
      start_time,
      end_time,
      break_minutes: break_minutes || 0,
      notes,
      created_by: req.user.id,
    });

    const isOverride = arbzgViolations.length > 0 && Boolean(arbzg_override);
    await AuditLog.log({
      actor_id: req.user.id,
      actor_name: req.user.username || 'Admin',
      action: 'SHIFT_CREATED',
      entity_type: 'shift',
      entity_id: id,
      is_override: isOverride,
      details: {
        employee: user.name,
        shift_date: normDate,
        time: `${start_time.slice(0, 5)}–${end_time.slice(0, 5)}`,
        break_minutes: break_minutes || 0,
        ...(isOverride ? { arbzg_override: true, override_reason: override_reason || null, violations: arbzgViolations.map((v) => v.rule) } : {}),
      },
    });

    res.status(201).json({
      message: isOverride ? 'Schicht mit ArbZG-Ausnahme gespeichert.' : 'Schicht gespeichert.',
      id,
      warning: warnings.length > 0 ? warnings.join(' ') : null,
      arbzgOverridden: isOverride,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// PUT /api/shifts/:id
const updateShift = async (req, res) => {
  try {
    const shift = await Shift.findById(req.params.id);
    if (!shift) return res.status(404).json({ message: 'Schicht nicht gefunden.' });

    const start_time = req.body.start_time || shift.start_time;
    const end_time = req.body.end_time || shift.end_time;
    const break_minutes = req.body.break_minutes !== undefined ? req.body.break_minutes : shift.break_minutes;
    const notes = req.body.notes !== undefined ? req.body.notes : shift.notes;
    const { arbzg_override, override_reason } = req.body;

    if (start_time.slice(0, 5) === end_time.slice(0, 5)) {
      return res.status(400).json({ message: 'Beginn und Ende dürfen nicht identisch sein.' });
    }

    const normDate = String(shift.shift_date).slice(0, 10);

    // 1. Zeitüberschneidung prüfen (aktuelle Schicht ausschließen)
    const adjacentShifts = await Shift.findAdjacentByUser(shift.user_id, normDate);
    const overlap = findOverlappingShift(
      { shift_date: normDate, start_time, end_time },
      adjacentShifts,
      shift.id
    );
    if (overlap) {
      return res.status(409).json({
        message: `Zeitüberschneidung mit bestehender Schicht am ${String(overlap.shift_date).slice(0, 10)} (${overlap.start_time.slice(0, 5)}–${overlap.end_time.slice(0, 5)}).`,
      });
    }

    // 2. ArbZG prüfen (mit expliziter Admin-Ausnahme)
    const arbzgViolations = checkArbZG(
      { shift_date: normDate, start_time, end_time, break_minutes: break_minutes || 0 },
      adjacentShifts,
      shift.id
    );
    if (arbzgViolations.length > 0 && !arbzg_override) {
      return res.status(422).json({
        code: 'ARBZG_WARNING',
        message: arbzgViolations[0].message,
        violations: arbzgViolations,
      });
    }

    const warnings = [];
    const user = await User.findById(shift.user_id);

    const approvedLeave = await LeaveRequest.findApprovedForUserOnDate(shift.user_id, normDate);
    if (approvedLeave) {
      warnings.push(
        `Hinweis: Genehmigte Abwesenheit (${LEAVE_LABELS[approvedLeave.type] || approvedLeave.type}) am ${normDate}.`
      );
    }

    const avail = await Availability.findForUserOnDate(shift.user_id, normDate);
    if (avail?.status === 'unavailable') {
      warnings.push(
        `Hinweis: Mitarbeiter hat sich am ${normDate} als „Nicht verfügbar“ gemeldet${avail.note ? ` (${avail.note})` : ''}.`
      );
    } else if (avail?.status === 'limited' && avail.start_time && avail.end_time) {
      const avStart = avail.start_time.slice(0, 5);
      const avEnd = avail.end_time.slice(0, 5);
      const shiftInt = toIntervalMinutes(normDate, start_time, end_time);
      const availInt = toIntervalMinutes(normDate, avStart, avEnd);
      if (shiftInt.start < availInt.start || shiftInt.end > availInt.end) {
        warnings.push(
          `Hinweis: Eingeschränkte Verfügbarkeit am ${normDate} (${avStart}–${avEnd}).`
        );
      }
    }

    if (user) {
      const { start: ws, end: we } = getWeekRange(normDate);
      const otherH = await Shift.getTotalHoursByWeek(shift.user_id, ws, we, shift.id);
      const newH = calcShiftHours(start_time, end_time, break_minutes || 0);
      if (willExceedContract(otherH, newH, user.weekly_hours)) {
        warnings.push(
          `Achtung: ${(otherH + newH).toFixed(1)}h diese Woche überschreitet Vertrag (${user.weekly_hours}h).`
        );
      }
    }

    await Shift.update(req.params.id, { start_time, end_time, break_minutes, notes });

    const isOverride = arbzgViolations.length > 0 && Boolean(arbzg_override);
    await AuditLog.log({
      actor_id: req.user.id,
      actor_name: req.user.username || 'Admin',
      action: 'SHIFT_UPDATED',
      entity_type: 'shift',
      entity_id: shift.id,
      is_override: isOverride,
      details: {
        employee: shift.user_name || user?.name || String(shift.user_id),
        shift_date: normDate,
        before: `${shift.start_time.slice(0, 5)}–${shift.end_time.slice(0, 5)} (${shift.break_minutes || 0}m)`,
        after: `${start_time.slice(0, 5)}–${end_time.slice(0, 5)} (${break_minutes || 0}m)`,
        ...(isOverride ? { arbzg_override: true, override_reason: override_reason || null, violations: arbzgViolations.map((v) => v.rule) } : {}),
      },
    });

    res.json({
      message: isOverride ? 'Schicht mit ArbZG-Ausnahme aktualisiert.' : 'Schicht aktualisiert.',
      warning: warnings.length > 0 ? warnings.join(' ') : null,
      arbzgOverridden: isOverride,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// DELETE /api/shifts/:id
const deleteShift = async (req, res) => {
  try {
    const shift = await Shift.findById(req.params.id);
    if (!shift) return res.status(404).json({ message: 'Schicht nicht gefunden.' });
    await Shift.delete(req.params.id);

    await AuditLog.log({
      actor_id: req.user.id,
      actor_name: req.user.username || 'Admin',
      action: 'SHIFT_DELETED',
      entity_type: 'shift',
      entity_id: shift.id,
      details: {
        employee: shift.user_name,
        shift_date: String(shift.shift_date).slice(0, 10),
        time: `${shift.start_time.slice(0, 5)}–${shift.end_time.slice(0, 5)}`,
      },
    });

    res.json({ message: 'Schicht gelöscht.' });
  } catch (err) {
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// POST /api/shifts/notify — In-App Benachrichtigungen für alle (und optional E-Mail falls SMTP konfiguriert)
const notifyAll = async (req, res) => {
  try {
    const { year, month, week } = req.body;
    let start;
    let end;
    let isMonthly = false;
    let periodLabel = '';

    if (year && month) {
      const range = getMonthRange(year, month);
      start = range.start;
      end = range.end;
      isMonthly = true;
      periodLabel = `${DE_MONTHS[range.month - 1]} ${range.year}`;
    } else {
      const range = getWeekRange(week);
      start = range.start;
      end = range.end;
      periodLabel = `${start} – ${end}`;
    }

    const shifts = await Shift.findAllByDateRange(start, end);
    const users = await User.findAll();
    const smtpConfigured = Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASS);

    let notifiedInApp = 0;
    let emailsSent = 0;

    for (const u of users) {
      if (!u.is_active || u.role === 'admin') continue;
      const ushifts = shifts.filter((s) => s.user_id === u.id);
      if (!ushifts.length) continue;

      await Notification.create({
        user_id: u.id,
        title: `📅 Schichtplan veröffentlicht (${periodLabel})`,
        message: `Dein Schichtplan für ${periodLabel} ist online (${ushifts.length} ${ushifts.length === 1 ? 'Schicht' : 'Schichten'}).`,
        type: 'shift',
      });
      notifiedInApp++;

      if (smtpConfigured && u.email) {
        try {
          await sendShiftNotification(u, ushifts, start, end, { isMonthly });
          emailsSent++;
        } catch (mailErr) {
          console.error(`SMTP-Fehler für ${u.username}:`, mailErr.message);
        }
      }
    }

    const suffix = emailsSent > 0 ? ` (+ ${emailsSent} E-Mails)` : '';
    res.json({
      message: `Benachrichtigung an ${notifiedInApp} Mitarbeiter gesendet${suffix}.`,
      notifiedInApp,
      emailsSent,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Fehler beim Senden.' });
  }
};

// GET /api/shifts/hours-summary?week=...
const getHoursSummary = async (req, res) => {
  try {
    const { start, end } = getWeekRange(req.query.week);
    const users = await User.findAll();
    const summary = await Promise.all(
      users
        .filter((u) => u.is_active && u.role === 'employee')
        .map(async (u) => {
          const h = await Shift.getTotalHoursByWeek(u.id, start, end);
          return {
            user_id: u.id,
            name: u.name,
            employment_type: u.employment_type,
            contract_hours: parseFloat(u.weekly_hours),
            worked_hours: parseFloat(h.toFixed(1)),
            exceeded: h > parseFloat(u.weekly_hours),
          };
        })
    );
    res.json({ weekStart: start, weekEnd: end, summary });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// POST /api/shifts/copy-week — Vorwoche in Zielwoche kopieren (überspringt Überschneidungen & genehmigten Urlaub)
const copyWeek = async (req, res) => {
  try {
    const { targetWeek, sourceWeek } = req.body;
    const targetRange = getWeekRange(targetWeek);
    let sourceStart;
    let sourceEnd;

    if (sourceWeek) {
      const sr = getWeekRange(sourceWeek);
      sourceStart = sr.start;
      sourceEnd = sr.end;
    } else {
      const targetMon = parseLocalDate(targetRange.start);
      const prevMon = new Date(targetMon.getFullYear(), targetMon.getMonth(), targetMon.getDate() - 7);
      const sr = getWeekRange(fmtLocal(prevMon));
      sourceStart = sr.start;
      sourceEnd = sr.end;
    }

    if (sourceStart === targetRange.start) {
      return res.status(400).json({ message: 'Quell- und Zielwoche dürfen nicht identisch sein.' });
    }

    const [sourceShifts, users] = await Promise.all([
      Shift.findAllByWeek(sourceStart, sourceEnd),
      User.findAll(),
    ]);

    const activeEmployeeIds = new Set(
      users.filter((u) => u.is_active && u.role === 'employee').map((u) => u.id)
    );

    const srcMonDate = parseLocalDate(sourceStart);
    const tgtMonDate = parseLocalDate(targetRange.start);
    const dayDelta = Math.round((tgtMonDate - srcMonDate) / 86400000);

    let copied = 0;
    let skippedOverlap = 0;
    let skippedLeave = 0;

    for (const s of sourceShifts) {
      if (!activeEmployeeIds.has(s.user_id)) continue;

      const origDate = parseLocalDate(s.shift_date);
      const newDateObj = new Date(origDate.getFullYear(), origDate.getMonth(), origDate.getDate() + dayDelta);
      const targetDate = fmtLocal(newDateObj);

      // 1. Genehmigte Abwesenheit prüfen -> überspringen
      const approvedLeave = await LeaveRequest.findApprovedForUserOnDate(s.user_id, targetDate);
      if (approvedLeave) {
        skippedLeave++;
        continue;
      }

      // 2. Duplikat / Zeitüberschneidung (inkl. Nachtschichten) prüfen -> überspringen
      const adjacent = await Shift.findAdjacentByUser(s.user_id, targetDate);
      const overlap = findOverlappingShift(
        { shift_date: targetDate, start_time: s.start_time, end_time: s.end_time },
        adjacent
      );
      if (overlap) {
        skippedOverlap++;
        continue;
      }

      await Shift.create({
        user_id: s.user_id,
        shift_date: targetDate,
        start_time: s.start_time,
        end_time: s.end_time,
        break_minutes: s.break_minutes || 0,
        notes: s.notes || null,
        created_by: req.user.id,
      });
      copied++;
    }

    const skipped = skippedOverlap + skippedLeave;
    await AuditLog.log({
      actor_id: req.user.id,
      actor_name: req.user.username || 'Admin',
      action: 'WEEK_COPIED',
      entity_type: 'shift',
      details: { sourceStart, targetStart: targetRange.start, copied, skippedOverlap, skippedLeave },
    });

    res.json({
      message: `${copied} ${copied === 1 ? 'Schicht' : 'Schichten'} kopiert, ${skipped} übersprungen (${skippedOverlap} Überschneidung/Duplikat, ${skippedLeave} Urlaub/Krank).`,
      copied,
      skipped,
      skippedOverlap,
      skippedLeave,
      sourceRange: { start: sourceStart, end: sourceEnd },
      targetRange,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Fehler beim Kopieren der Woche.' });
  }
};

module.exports = { getShifts, getByMonth, createShift, updateShift, deleteShift, notifyAll, getHoursSummary, copyWeek };
