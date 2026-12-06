const Shift = require('../models/Shift');
const User = require('../models/User');
const LeaveRequest = require('../models/LeaveRequest');
const ShiftSwap = require('../models/ShiftSwap');
const { calcShiftHours } = require('../utils/hoursCalculator');

const fmtLocal = (d) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

// Anzahl der Tage einer Abwesenheit, die in den gewählten Monat fallen
const countOverlapDays = (leaveStart, leaveEnd, monthStart, monthEnd) => {
  const s = leaveStart > monthStart ? leaveStart : monthStart;
  const e = leaveEnd < monthEnd ? leaveEnd : monthEnd;
  if (s > e) return 0;
  const d1 = new Date(s + 'T12:00:00');
  const d2 = new Date(e + 'T12:00:00');
  return Math.round((d2 - d1) / 86400000) + 1;
};

// GET /api/reports/pending-count — Anzahl offener Anträge (Badge im Admin-Dashboard)
const getPendingCount = async (req, res) => {
  try {
    const [pendingLeaves, pendingSwaps] = await Promise.all([
      LeaveRequest.countPending(),
      ShiftSwap.countPending(),
    ]);
    res.json({
      leaves: pendingLeaves,
      swaps: pendingSwaps,
      total: pendingLeaves + pendingSwaps,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

// GET /api/reports/monthly?year=2026&month=5 — Vollständiger Monatsbericht
const getMonthlyReport = async (req, res) => {
  try {
    const year = parseInt(req.query.year, 10) || new Date().getFullYear();
    const month = parseInt(req.query.month, 10) || new Date().getMonth() + 1;
    const daysInMonth = new Date(year, month, 0).getDate();
    const start = `${year}-${String(month).padStart(2, '0')}-01`;
    const end = `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;
    const weeks = daysInMonth / 7;

    const [users, shifts, approvedLeaves, pendingLeaves, pendingSwaps] = await Promise.all([
      User.findAll(),
      Shift.findAllByDateRange(start, end),
      LeaveRequest.findApprovedByDateRange(start, end),
      LeaveRequest.countPending(),
      ShiftSwap.countPending(),
    ]);

    const activeEmployees = users.filter((u) => u.is_active && u.role === 'employee');

    // Tagesabdeckung initialisieren
    const dailyMap = {};
    const daily = Array.from({ length: daysInMonth }, (_, i) => {
      const d = new Date(year, month - 1, i + 1);
      const dateStr = fmtLocal(d);
      const entry = { day: i + 1, date: dateStr, dow: d.getDay(), shift_count: 0, total_hours: 0 };
      dailyMap[dateStr] = entry;
      return entry;
    });

    // Stunden & Schichten pro Mitarbeiter aggregieren
    const empShifts = {};
    let totalHours = 0;
    for (const s of shifts) {
      const h = calcShiftHours(s.start_time, s.end_time, s.break_minutes || 0);
      totalHours += h;
      if (!empShifts[s.user_id]) empShifts[s.user_id] = { hours: 0, count: 0 };
      empShifts[s.user_id].hours += h;
      empShifts[s.user_id].count += 1;

      const dKey = String(s.shift_date).slice(0, 10);
      if (dailyMap[dKey]) {
        dailyMap[dKey].shift_count += 1;
        dailyMap[dKey].total_hours = parseFloat((dailyMap[dKey].total_hours + h).toFixed(1));
      }
    }

    // Urlaubs-/Krankheitstage pro Mitarbeiter im Monat
    const empLeaves = {};
    let approvedLeaveDays = 0;
    for (const l of approvedLeaves) {
      const days = countOverlapDays(
        String(l.start_date).slice(0, 10),
        String(l.end_date).slice(0, 10),
        start,
        end
      );
      empLeaves[l.user_id] = (empLeaves[l.user_id] || 0) + days;
      approvedLeaveDays += days;
    }

    let overtimeEmployees = 0;
    let totalContractHours = 0;

    const employees = activeEmployees.map((u) => {
      const worked = empShifts[u.id]?.hours || 0;
      const count = empShifts[u.id]?.count || 0;
      const contractMonth = parseFloat(u.weekly_hours) * weeks;
      const diff = worked - contractMonth;
      const utilization = contractMonth > 0 ? Math.round((worked / contractMonth) * 100) : 0;

      totalContractHours += contractMonth;
      if (diff > 0.05) overtimeEmployees += 1;

      return {
        user_id: u.id,
        name: u.name,
        employment_type: u.employment_type,
        weekly_hours: parseFloat(u.weekly_hours),
        contract_month_hours: parseFloat(contractMonth.toFixed(1)),
        worked_hours: parseFloat(worked.toFixed(1)),
        diff_hours: parseFloat(diff.toFixed(1)),
        hour_balance: parseFloat(u.hour_balance || 0),
        shift_count: count,
        avg_shift_hours: count > 0 ? parseFloat((worked / count).toFixed(1)) : 0,
        leave_days: empLeaves[u.id] || 0,
        utilization_pct: utilization,
      };
    });

    res.json({
      year,
      month,
      start,
      end,
      kpis: {
        totalShifts: shifts.length,
        totalHours: parseFloat(totalHours.toFixed(1)),
        totalContractHours: parseFloat(totalContractHours.toFixed(1)),
        avgUtilization: totalContractHours > 0 ? Math.round((totalHours / totalContractHours) * 100) : 0,
        activeEmployees: activeEmployees.length,
        overtimeEmployees,
        approvedLeaveDays,
        pendingLeaves,
        pendingSwaps,
        pendingTotal: pendingLeaves + pendingSwaps,
      },
      employees,
      daily,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
};

module.exports = { getPendingCount, getMonthlyReport };
