// Tatsächliche Arbeitsstunden einer Schicht berechnen (inkl. Nachtschichten über Mitternacht)
const calcShiftHours = (startTime, endTime, breakMinutes = 0) => {
  const [sh, sm] = String(startTime).split(':').map(Number);
  const [eh, em] = String(endTime).split(':').map(Number);
  const startMin = sh * 60 + sm;
  let endMin = eh * 60 + em;
  if (startMin === endMin) return 0;
  if (endMin < startMin) endMin += 1440; // Nachtschicht über Mitternacht
  const totalMinutes = endMin - startMin - (breakMinutes || 0);
  return Math.max(0, totalMinutes / 60);
};

// Schicht (Datum + Beginn/Ende) in absolute Minutenintervalle umrechnen (frei von Sommerzeit-/UTC-Fehlern)
const toIntervalMinutes = (shiftDate, startTime, endTime) => {
  const [y, m, d] = String(shiftDate).slice(0, 10).split('-').map(Number);
  const dayBaseMin = Math.floor(Date.UTC(y, m - 1, d) / 60000);
  const [sh, sm] = String(startTime).split(':').map(Number);
  const [eh, em] = String(endTime).split(':').map(Number);
  const startOffset = sh * 60 + sm;
  let endOffset = eh * 60 + em;
  if (endOffset <= startOffset) endOffset += 1440; // Übergang in den Folgetag
  return {
    start: dayBaseMin + startOffset,
    end: dayBaseMin + endOffset,
  };
};

// Zeitüberschneidung prüfen (inkl. Nachtschichten über Mitternacht und angrenzender Tage)
// Gibt die kollidierende Schicht oder null zurück
const findOverlappingShift = (candidate, existingShifts, excludeShiftId = null) => {
  const cand = toIntervalMinutes(candidate.shift_date, candidate.start_time, candidate.end_time);
  const exclId = excludeShiftId !== null && excludeShiftId !== undefined ? parseInt(excludeShiftId, 10) : null;

  for (const s of existingShifts) {
    if (exclId !== null && parseInt(s.id, 10) === exclId) continue;
    const ex = toIntervalMinutes(s.shift_date, s.start_time, s.end_time);
    // Halboffenes Intervall [Start, Ende): exakter Übergang (z. B. 06:00 Ende und 06:00 Beginn) ist kein Konflikt
    if (cand.start < ex.end && ex.start < cand.end) {
      return s;
    }
  }
  return null;
};

// Prüfen, ob die vertragliche Wochenstundengrenze überschritten wird
const willExceedContract = (currentHours, newShiftHours, contractHours) => {
  return currentHours + newShiftHours > contractHours;
};

// Minuten in das Format H:MM umwandeln
const minutesToHHMM = (minutes) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
};

module.exports = {
  calcShiftHours,
  toIntervalMinutes,
  findOverlappingShift,
  willExceedContract,
  minutesToHHMM,
};
