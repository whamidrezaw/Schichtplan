const { toIntervalMinutes, calcShiftHours } = require('./hoursCalculator');

/**
 * Prüft eine geplante Schicht gegen das deutsche Arbeitszeitgesetz (ArbZG):
 *  - §4 ArbZG: mind. 30 Min. Pause bei >6 Std., mind. 45 Min. Pause bei >9 Std.
 *  - §3 ArbZG: max. 10 Std. Netto-Arbeitszeit pro Tag
 *  - §5 ArbZG: mind. 11 Std. (660 Min.) ununterbrochene Ruhezeit zwischen zwei Schichten
 *
 * Gibt ein Array von Verstößen zurück: [{ rule, message }]
 */
const checkArbZG = (candidate, adjacentShifts = [], excludeShiftId = null) => {
  const violations = [];
  const cand = toIntervalMinutes(candidate.shift_date, candidate.start_time, candidate.end_time);
  const grossMin = cand.end - cand.start;
  const breakMin = parseInt(candidate.break_minutes, 10) || 0;
  const netMin = Math.max(0, grossMin - breakMin);

  // §4 ArbZG — Gesetzliche Ruhepausen
  if (grossMin > 540 && breakMin < 45) {
    violations.push({
      rule: 'ARBZG_BREAK_45',
      message: `§4 ArbZG: Bei Schichten über 9 Std. sind mind. 45 Min. Pause vorgeschrieben (aktuell: ${breakMin} Min.).`,
    });
  } else if (grossMin > 360 && breakMin < 30) {
    violations.push({
      rule: 'ARBZG_BREAK_30',
      message: `§4 ArbZG: Bei Schichten über 6 Std. sind mind. 30 Min. Pause vorgeschrieben (aktuell: ${breakMin} Min.).`,
    });
  }

  // §3 ArbZG — Höchstarbeitszeit 10 Std./Tag
  if (netMin > 600) {
    violations.push({
      rule: 'ARBZG_MAX_10H',
      message: `§3 ArbZG: Netto-Arbeitszeit (${(netMin / 60).toFixed(1)} Std.) überschreitet das gesetzliche Maximum von 10 Std./Tag.`,
    });
  }

  // §3 ArbZG — Kumulierte Netto-Arbeitszeit bei Mehrfachschichten am selben Tag (> 10 Std.)
  const exclId = excludeShiftId !== null && excludeShiftId !== undefined ? parseInt(excludeShiftId, 10) : null;
  const candDate = String(candidate.shift_date).slice(0, 10);
  const sameDayOther = adjacentShifts.filter(
    (s) =>
      (exclId === null || parseInt(s.id, 10) !== exclId) &&
      String(s.shift_date).slice(0, 10) === candDate
  );
  if (sameDayOther.length > 0) {
    const existingSameDayMin = sameDayOther.reduce(
      (sum, s) => sum + Math.round(calcShiftHours(s.start_time, s.end_time, s.break_minutes || 0) * 60),
      0
    );
    const combinedNet = netMin + existingSameDayMin;
    if (combinedNet > 600) {
      violations.push({
        rule: 'ARBZG_DAILY_COMBINED_10H',
        message: `§3 ArbZG: Gesamte Netto-Arbeitszeit an diesem Tag läge bei ${(combinedNet / 60).toFixed(1)} Std. (über dem Maximum von 10 Std./Tag).`,
      });
    }
  }

  // §5 ArbZG — 11 Stunden ununterbrochene Ruhezeit (660 Minuten)
  for (const s of adjacentShifts) {
    if (exclId !== null && parseInt(s.id, 10) === exclId) continue;
    const ex = toIntervalMinutes(s.shift_date, s.start_time, s.end_time);
    const sDate = String(s.shift_date).slice(0, 10);
    const sRange = `${String(s.start_time).slice(0, 5)}–${String(s.end_time).slice(0, 5)}`;

    // Vorherige Schicht endete vor Beginn der neuen Schicht
    if (ex.end <= cand.start) {
      const restMin = cand.start - ex.end;
      if (restMin < 660) {
        violations.push({
          rule: 'ARBZG_REST_11H',
          message: `§5 ArbZG: Nur ${(restMin / 60).toFixed(1)} Std. Ruhezeit nach Schicht am ${sDate} (${sRange}) – vorgeschrieben sind mind. 11 Std.`,
        });
      }
    }
    // Neue Schicht endet vor Beginn der nächsten Schicht
    if (cand.end <= ex.start) {
      const restMin = ex.start - cand.end;
      if (restMin < 660) {
        violations.push({
          rule: 'ARBZG_REST_11H',
          message: `§5 ArbZG: Nur ${(restMin / 60).toFixed(1)} Std. Ruhezeit vor Schicht am ${sDate} (${sRange}) – vorgeschrieben sind mind. 11 Std.`,
        });
      }
    }
  }

  return violations;
};

module.exports = { checkArbZG };
