const nodemailer = require('nodemailer');

const DE_DAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const DE_MONTHS = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

// Transporter für E-Mail-Versand erstellen
const createTransporter = () => {
  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: parseInt(process.env.EMAIL_PORT, 10) || 587,
    secure: false,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
  });
};

// HTML-Sonderzeichen sicher escapen (Schutz vor HTML/XSS-Injection in E-Mails)
const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// Sicheres lokales Datum-Parsing ohne UTC-Shift
const parseSafeDate = (dateStr) => new Date(String(dateStr).slice(0, 10) + 'T12:00:00');

// Datum formatieren
const formatDate = (dateStr) => {
  const date = parseSafeDate(dateStr);
  return `${DE_DAYS[date.getDay()]}, ${date.getDate()}.${date.getMonth() + 1}.${date.getFullYear()}`;
};

const getWeekNumber = (dateStr) => {
  const date = parseSafeDate(dateStr);
  const startOfYear = new Date(date.getFullYear(), 0, 1);
  return Math.ceil(((date - startOfYear) / 86400000 + startOfYear.getDay() + 1) / 7);
};

// Schichtplan per E-Mail senden (Woche oder Monat)
const sendShiftNotification = async (user, shifts, periodStart, periodEnd, { isMonthly = false } = {}) => {
  if (!user.email) return;

  const startObj = parseSafeDate(periodStart);
  const periodTitle = isMonthly
    ? `${DE_MONTHS[startObj.getMonth()]} ${startObj.getFullYear()}`
    : `KW ${getWeekNumber(periodStart)}`;

  const shiftsHtml = [...shifts]
    .sort((a, b) => String(a.shift_date).localeCompare(String(b.shift_date)) || a.start_time.localeCompare(b.start_time))
    .map(
      (s) => `
      <tr>
        <td style="padding:8px 12px;border-bottom:1px solid #eee;">${formatDate(s.shift_date)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #eee;font-weight:bold;">
          ${s.start_time.slice(0, 5)} – ${s.end_time.slice(0, 5)} Uhr
        </td>
        <td style="padding:8px 12px;border-bottom:1px solid #eee;color:#666;">${escapeHtml(s.notes || '')}</td>
      </tr>
    `
    )
    .join('');

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
      <div style="background:#2563eb;padding:24px;border-radius:8px 8px 0 0;">
        <h2 style="color:white;margin:0;">📅 Dein Schichtplan (${periodTitle})</h2>
        <p style="color:#bfdbfe;margin:8px 0 0;">Zeitraum: ${formatDate(periodStart)} – ${formatDate(periodEnd)}</p>
      </div>
      <div style="background:#fff;padding:24px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px;">
        <p>Hallo <strong>${escapeHtml(user.name)}</strong>,</p>
        <p>dein Schichtplan für ${isMonthly ? periodTitle : 'die kommende Woche'} wurde veröffentlicht:</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;">
          <thead>
            <tr style="background:#f3f4f6;">
              <th style="padding:8px 12px;text-align:left;">Tag</th>
              <th style="padding:8px 12px;text-align:left;">Uhrzeit</th>
              <th style="padding:8px 12px;text-align:left;">Notiz</th>
            </tr>
          </thead>
          <tbody>${shiftsHtml}</tbody>
        </table>
        <p style="color:#6b7280;font-size:14px;">
          Bitte melde dich bei Fragen bei deinem Vorgesetzten.
        </p>
      </div>
    </div>
  `;

  const transporter = createTransporter();
  await transporter.sendMail({
    from: process.env.EMAIL_FROM,
    to: user.email,
    subject: `Schichtplan ${periodTitle} – ${user.name}`,
    html,
  });
};

module.exports = { sendShiftNotification, escapeHtml, formatDate };
