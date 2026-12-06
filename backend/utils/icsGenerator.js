const escapeIcsText = (str) =>
  String(str ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');

const pad2 = (n) => String(n).padStart(2, '0');

const addOneDay = (dateStr) => {
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
};

const toIcsLocalDateTime = (dateStr, timeStr) => {
  const cleanDate = String(dateStr).slice(0, 10).replace(/-/g, '');
  const [h, m] = String(timeStr).slice(0, 5).split(':');
  return `${cleanDate}T${h}${m}00`;
};

const toUtcStamp = (date = new Date()) =>
  `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`;

/**
 * Erzeugt einen RFC 5545 konformen .ics Kalender-Feed (inkl. Nachtschichten über Mitternacht)
 */
const generateIcs = (userName, shifts = []) => {
  const stamp = toUtcStamp();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Schichtplan//Kalender//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`Schichtplan – ${userName}`)}`,
    'X-WR-TIMEZONE:Europe/Berlin',
  ];

  for (const s of shifts) {
    const startDate = String(s.shift_date).slice(0, 10);
    const startHHMM = String(s.start_time).slice(0, 5);
    const endHHMM = String(s.end_time).slice(0, 5);
    const isOvernight = endHHMM <= startHHMM;
    const endDate = isOvernight ? addOneDay(startDate) : startDate;

    const summary = s.notes
      ? `Schicht (${startHHMM}–${endHHMM}) – ${s.notes}`
      : `Schicht (${startHHMM}–${endHHMM})`;

    const descParts = [`Uhrzeit: ${startHHMM} – ${endHHMM} Uhr`];
    if (s.break_minutes > 0) descParts.push(`Pause: ${s.break_minutes} Min.`);
    if (s.notes) descParts.push(`Notiz: ${s.notes}`);

    lines.push(
      'BEGIN:VEVENT',
      `UID:shift-${s.id}@schichtplan.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Europe/Berlin:${toIcsLocalDateTime(startDate, startHHMM)}`,
      `DTEND;TZID=Europe/Berlin:${toIcsLocalDateTime(endDate, endHHMM)}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR', '');
  return lines.join('\r\n');
};

module.exports = { generateIcs, escapeIcsText };
