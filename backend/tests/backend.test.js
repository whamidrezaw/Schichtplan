const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const jwt = require('jsonwebtoken');

const {
  calcShiftHours,
  findOverlappingShift,
  willExceedContract,
  minutesToHHMM,
} = require('../utils/hoursCalculator');
const { escapeHtml, formatDate } = require('../utils/notifications');
const { adminOnly } = require('../middleware/roleCheck');
const { protect } = require('../middleware/auth');
const db = require('../config/database');
const ShiftSwap = require('../models/ShiftSwap');
const LeaveRequest = require('../models/LeaveRequest');
const Shift = require('../models/Shift');
const User = require('../models/User');
const swapController = require('../controllers/swapController');
const shiftController = require('../controllers/shiftController');
const { requestLogger, sanitizePath } = require('../utils/logger');
const leavesRouter = require('../routes/leaves');
const { checkArbZG } = require('../utils/arbzgGuard');
const { generateIcs } = require('../utils/icsGenerator');
const AuditLog = require('../models/AuditLog');
const Availability = require('../models/Availability');
const Notification = require('../models/Notification');
const calendarController = require('../controllers/calendarController');
const availabilityController = require('../controllers/availabilityController');
process.env.NODE_ENV = 'test';
const { healthCheck } = require('../server');

// ── 1. Hours Calculator & Overnight Shifts ──
test('hoursCalculator: calculates day and overnight shift duration with break deduction', () => {
  assert.equal(calcShiftHours('06:00', '14:00', 30), 7.5);
  assert.equal(calcShiftHours('08:30', '12:00', 0), 3.5);
  assert.equal(calcShiftHours('22:00', '06:00', 0), 8);
  assert.equal(calcShiftHours('22:00', '06:00', 30), 7.5);
  assert.equal(calcShiftHours('08:00', '08:00', 0), 0);
  assert.equal(calcShiftHours('08:00', '08:30', 60), 0);
});

test('hoursCalculator: detects contract hours overflow accurately', () => {
  assert.equal(willExceedContract(15, 6, 20), true);
  assert.equal(willExceedContract(14, 6, 20), false);
  assert.equal(willExceedContract(20, 0.5, 20), true);
});

test('hoursCalculator: formats minutes to H:MM', () => {
  assert.equal(minutesToHHMM(90), '1:30');
  assert.equal(minutesToHHMM(65), '1:05');
  assert.equal(minutesToHHMM(0), '0:00');
});

// ── 2. Multi-Shift & Overnight Overlap Detection (BUG-001) ──
test('findOverlappingShift: allows 2 non-overlapping shifts on same day and exact boundary touch', () => {
  const existing = [
    { id: 1, shift_date: '2026-05-10', start_time: '06:00:00', end_time: '10:00:00' },
  ];
  assert.equal(
    findOverlappingShift({ shift_date: '2026-05-10', start_time: '15:00', end_time: '19:00' }, existing),
    null
  );
  assert.equal(
    findOverlappingShift({ shift_date: '2026-05-10', start_time: '10:00', end_time: '14:00' }, existing),
    null
  );
});

test('findOverlappingShift: catches same-day overlap and respects excludeShiftId on edit', () => {
  const existing = [
    { id: 10, shift_date: '2026-05-10', start_time: '06:00:00', end_time: '14:00:00' },
  ];
  const hit = findOverlappingShift({ shift_date: '2026-05-10', start_time: '12:00', end_time: '18:00' }, existing);
  assert.equal(hit?.id, 10);

  // Editing shift 10 itself should NOT conflict with itself
  const selfEdit = findOverlappingShift(
    { shift_date: '2026-05-10', start_time: '07:00', end_time: '15:00' },
    existing,
    10
  );
  assert.equal(selfEdit, null);
});

test('findOverlappingShift: detects overnight shift crossing midnight into next day', () => {
  const prevNight = [
    { id: 21, shift_date: '2026-05-10', start_time: '22:00:00', end_time: '06:00:00' },
  ];
  // Next morning 05:00–12:00 overlaps previous night's 22:00–06:00
  const hit = findOverlappingShift({ shift_date: '2026-05-11', start_time: '05:00', end_time: '12:00' }, prevNight);
  assert.equal(hit?.id, 21);

  // Next morning 06:00–14:00 touches boundary cleanly -> allowed
  const ok = findOverlappingShift({ shift_date: '2026-05-11', start_time: '06:00', end_time: '14:00' }, prevNight);
  assert.equal(ok, null);

  // New overnight shift on 2026-05-10 colliding with existing early shift on 2026-05-11
  const nextMorning = [
    { id: 22, shift_date: '2026-05-11', start_time: '04:00:00', end_time: '10:00:00' },
  ];
  const hitForward = findOverlappingShift(
    { shift_date: '2026-05-10', start_time: '22:00', end_time: '06:00' },
    nextMorning
  );
  assert.equal(hitForward?.id, 22);
});

// ── 3. CSV Formula Injection + Leading Whitespace + Newlines (SEC-001) ──
test('csvUtils: neutralizes formula injection, leading spaces, newlines, quotes, and delimiters', async () => {
  const csvModUrl = pathToFileURL(path.resolve(__dirname, '../../frontend/src/utils/csvUtils.js')).href;
  const { escapeCsvCell, buildCsv } = await import(csvModUrl);

  assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(escapeCsvCell('   =HYPERLINK("http://evil")'), `"'   =HYPERLINK(""http://evil"")"`);
  assert.equal(escapeCsvCell('\t+1+1'), `"'	+1+1"`);
  assert.equal(escapeCsvCell(' -2+3'), `"' -2+3"`);
  assert.equal(escapeCsvCell('@SUM(A1)'), `"'@SUM(A1)"`);
  assert.equal(escapeCsvCell('Max\n=CMD()'), `"Max =CMD()"`);
  assert.equal(escapeCsvCell('Line1\r\nLine2; "Chef"'), `"Line1 Line2; ""Chef"""`);

  const out = buildCsv(['Name', 'Std'], [['   =1+1', '40']], ';');
  assert.ok(out.startsWith('\uFEFF"Name";"Std"\n"\'   =1+1";"40"'));
});

// ── 4. Swap ACID Transaction & Rollback (DATA-001) ──
test('ShiftSwap.approveAndReassignTx: commits on success and rolls back on failure', async () => {
  const origGetConn = db.pool.getConnection;
  const ops = [];

  try {
    // Success path (strict lock ordering: SELECT shift_swaps FOR UPDATE -> SELECT shifts FOR UPDATE -> UPDATE -> UPDATE)
    let okStep = 0;
    db.pool.getConnection = async () => ({
      beginTransaction: async () => ops.push('BEGIN'),
      execute: async (sql) => {
        okStep++;
        ops.push(sql.trim().split(' ')[0]);
        if (okStep === 1) return [[{ id: 5, shift_id: 99, requester_id: 2, status: 'pending' }]];
        if (okStep === 2) return [[{ id: 99, user_id: 2 }]];
        return [{ affectedRows: 1 }];
      },
      commit: async () => ops.push('COMMIT'),
      rollback: async () => ops.push('ROLLBACK'),
      release: () => ops.push('RELEASE'),
    });

    await ShiftSwap.approveAndReassignTx(5, 99, 12, 'OK', 1);
    assert.deepEqual(ops, ['BEGIN', 'SELECT', 'SELECT', 'UPDATE', 'UPDATE', 'COMMIT', 'RELEASE']);

    // Failure path -> must rollback and release
    const failOps = [];
    let callNum = 0;
    db.pool.getConnection = async () => ({
      beginTransaction: async () => failOps.push('BEGIN'),
      execute: async () => {
        callNum++;
        if (callNum === 1) {
          failOps.push('LOCK_SWAP');
          return [[{ id: 5, shift_id: 99, requester_id: 2, status: 'pending' }]];
        }
        if (callNum === 2) throw new Error('Simulated DB error');
      },
      commit: async () => failOps.push('COMMIT'),
      rollback: async () => failOps.push('ROLLBACK'),
      release: () => failOps.push('RELEASE'),
    });

    await assert.rejects(
      () => ShiftSwap.approveAndReassignTx(5, 99, 12, 'OK', 1),
      /Simulated DB error/
    );
    assert.deepEqual(failOps, ['BEGIN', 'LOCK_SWAP', 'ROLLBACK', 'RELEASE']);
  } finally {
    db.pool.getConnection = origGetConn;
  }
});

// ── 5. Swap Approved Leave Guard (BUG-002) ──
test('swapController.reviewSwap: blocks approval (409) if target colleague has approved leave', async () => {
  const origFindSwap = ShiftSwap.findById;
  const origFindLeave = LeaveRequest.findApprovedForUserOnDate;
  const origFindAdj = Shift.findAdjacentByUser;

  try {
    ShiftSwap.findById = async () => ({
      id: 7,
      shift_id: 42,
      requester_id: 2,
      target_user_id: 3,
      shift_date: '2026-06-15',
      start_time: '08:00:00',
      end_time: '16:00:00',
    });
    LeaveRequest.findApprovedForUserOnDate = async (uid, dt) =>
      uid === 3 && dt === '2026-06-15' ? { id: 9, type: 'urlaub' } : null;
    Shift.findAdjacentByUser = async () => [];

    let statusCode = null;
    let payload = null;
    const res = {
      status(code) {
        statusCode = code;
        return {
          json(body) {
            payload = body;
          },
        };
      },
      json(body) {
        payload = body;
      },
    };

    await swapController.reviewSwap(
      { params: { id: '7' }, body: { status: 'approved', target_user_id: 3 }, user: { id: 1, role: 'admin' } },
      res
    );

    assert.equal(statusCode, 409);
    assert.equal(payload.code, 'TARGET_ON_LEAVE');
  } finally {
    ShiftSwap.findById = origFindSwap;
    LeaveRequest.findApprovedForUserOnDate = origFindLeave;
    Shift.findAdjacentByUser = origFindAdj;
  }
});

// ── 6. Email XSS Escaping & Auth Middleware ──
test('notifications: escapes HTML to prevent XSS and formats German dates without UTC shift', () => {
  const escaped = escapeHtml('<script>alert("xss")</script> & "test"');
  assert.equal(escaped.includes('<script>'), false);
  assert.equal(formatDate('2026-05-25'), 'Montag, 25.5.2026');
  assert.equal(formatDate('2026-05-31'), 'Sonntag, 31.5.2026');
});

test('roleCheck & auth middleware: enforce JWT, active status, and admin-only boundaries', async () => {
  process.env.JWT_SECRET = 'test_secret_key_for_unit_tests_123456';
  const origFindById = User.findById;
  let statusCode = null;
  let nextCalled = false;
  const res = {
    status(code) {
      statusCode = code;
      return { json() {} };
    },
  };

  try {
    adminOnly({ user: { role: 'employee' } }, res, () => { nextCalled = true; });
    assert.equal(statusCode, 403);
    assert.equal(nextCalled, false);

    await protect({ headers: {} }, res, () => { nextCalled = true; });
    assert.equal(statusCode, 401);

    // Active user passes protect
    User.findById = async () => ({ id: 7, username: 'alex', role: 'admin', is_active: 1 });
    const token = jwt.sign({ id: 7, username: 'alex', role: 'admin' }, process.env.JWT_SECRET);
    const req = { headers: { authorization: `Bearer ${token}` } };
    await protect(req, res, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.equal(req.user.role, 'admin');

    // Deactivated user (is_active: 0) is rejected with 401 (SEC-002)
    nextCalled = false;
    statusCode = null;
    User.findById = async () => ({ id: 7, username: 'alex', role: 'employee', is_active: 0 });
    await protect(req, res, () => { nextCalled = true; });
    assert.equal(statusCode, 401);
    assert.equal(nextCalled, false);
  } finally {
    User.findById = origFindById;
  }
});

test('leaves route & logger sanitizePath: enforce adminOnly on /month (SEC-001) and redact calendar token (PRIV-001)', () => {
  const monthLayer = leavesRouter.stack.find(
    (layer) => layer.route && layer.route.path === '/month' && layer.route.methods.get
  );
  assert.ok(monthLayer, 'GET /month route must exist');
  const handlerNames = monthLayer.route.stack.map((s) => s.handle.name);
  assert.ok(handlerNames.includes('protect'), 'GET /month must use protect');
  assert.ok(handlerNames.includes('adminOnly'), 'GET /month must use adminOnly');

  assert.equal(
    sanitizePath('/shift/api/calendar/feed/abcdef0123456789abcdef0123456789abcdef0123456789.ics?v=1'),
    '/shift/api/calendar/feed/<REDACTED>?v=1'
  );
  assert.equal(sanitizePath('/api/shifts?week=2026-12-07'), '/api/shifts?week=2026-12-07');
});

// ── 7. Copy Previous Week: skips overlapping/duplicate shifts & approved leave days (FEAT-002) ──
test('shiftController.copyWeek: copies valid shifts and skips overlaps and approved leave days', async () => {
  const origFindWeek = Shift.findAllByWeek;
  const origFindUsers = User.findAll;
  const origFindLeave = LeaveRequest.findApprovedForUserOnDate;
  const origFindAdj = Shift.findAdjacentByUser;
  const origCreate = Shift.create;

  const createdShifts = [];

  try {
    User.findAll = async () => [
      { id: 2, role: 'employee', is_active: true },
      { id: 3, role: 'employee', is_active: true },
      { id: 4, role: 'employee', is_active: true },
    ];
    Shift.findAllByWeek = async () => [
      // Valid shift -> should be copied to 2026-06-08
      { id: 1, user_id: 2, shift_date: '2026-06-01', start_time: '08:00:00', end_time: '16:00:00', break_minutes: 30, notes: 'Kasse' },
      // User 3 has approved leave on 2026-06-09 -> should be skipped (leave)
      { id: 2, user_id: 3, shift_date: '2026-06-02', start_time: '08:00:00', end_time: '14:00:00', break_minutes: 0, notes: null },
      // User 4 already has overlapping shift on 2026-06-10 -> should be skipped (overlap)
      { id: 3, user_id: 4, shift_date: '2026-06-03', start_time: '09:00:00', end_time: '15:00:00', break_minutes: 0, notes: null },
    ];
    LeaveRequest.findApprovedForUserOnDate = async (uid, dt) =>
      uid === 3 && dt === '2026-06-09' ? { id: 99, type: 'urlaub' } : null;
    Shift.findAdjacentByUser = async (uid, dt) =>
      uid === 4 && dt === '2026-06-10'
        ? [{ id: 88, user_id: 4, shift_date: '2026-06-10', start_time: '10:00:00', end_time: '18:00:00' }]
        : [];
    Shift.create = async (payload) => {
      createdShifts.push(payload);
      return 100 + createdShifts.length;
    };

    let responseBody = null;
    const res = {
      status() { return { json(b) { responseBody = b; } }; },
      json(b) { responseBody = b; },
    };

    await shiftController.copyWeek(
      { body: { sourceWeek: '2026-06-01', targetWeek: '2026-06-08' }, user: { id: 1, role: 'admin' } },
      res
    );

    assert.equal(responseBody.copied, 1);
    assert.equal(responseBody.skipped, 2);
    assert.equal(responseBody.skippedLeave, 1);
    assert.equal(responseBody.skippedOverlap, 1);
    assert.equal(createdShifts.length, 1);
    assert.equal(createdShifts[0].shift_date, '2026-06-08');
    assert.equal(createdShifts[0].user_id, 2);
  } finally {
    Shift.findAllByWeek = origFindWeek;
    User.findAll = origFindUsers;
    LeaveRequest.findApprovedForUserOnDate = origFindLeave;
    Shift.findAdjacentByUser = origFindAdj;
    Shift.create = origCreate;
  }
});

// ── 8. Request Logger Middleware (OBS-001) ──
test('requestLogger: attaches X-Request-Id header and invokes next()', () => {
  const headers = {};
  let nextCalled = false;
  const req = { headers: {}, method: 'GET', originalUrl: '/api/health' };
  const res = {
    statusCode: 200,
    setHeader(k, v) { headers[k] = v; },
    on() {},
  };
  requestLogger(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.ok(headers['X-Request-Id'] && headers['X-Request-Id'].length >= 8);
});

// ── 9. ArbZG Guard (§3 Max 10h, §4 Pause 30/45m, §5 Ruhezeit 11h) ──
test('checkArbZG: flags §4 break, §3 max 10h, and §5 11h rest violations accurately', () => {
  // >6h with 0m break -> ARBZG_BREAK_30
  const v6 = checkArbZG({ shift_date: '2026-06-10', start_time: '08:00', end_time: '15:00', break_minutes: 0 }, []);
  assert.ok(v6.some((v) => v.rule === 'ARBZG_BREAK_30'));

  // >9h with 30m break -> ARBZG_BREAK_45
  const v9 = checkArbZG({ shift_date: '2026-06-10', start_time: '08:00', end_time: '18:00', break_minutes: 30 }, []);
  assert.ok(v9.some((v) => v.rule === 'ARBZG_BREAK_45'));

  // >10h net -> ARBZG_MAX_10H
  const v10 = checkArbZG({ shift_date: '2026-06-10', start_time: '06:00', end_time: '18:00', break_minutes: 45 }, []);
  assert.ok(v10.some((v) => v.rule === 'ARBZG_MAX_10H'));

  // §5 Ruhezeit: prev shift ends 23:00, next starts 07:00 (8h rest < 11h) -> ARBZG_REST_11H
  const prevShift = [{ id: 50, shift_date: '2026-06-09', start_time: '15:00:00', end_time: '23:00:00' }];
  const vRest = checkArbZG({ shift_date: '2026-06-10', start_time: '07:00', end_time: '13:00', break_minutes: 0 }, prevShift);
  assert.ok(vRest.some((v) => v.rule === 'ARBZG_REST_11H'));

  // Compliant: 11h gap (ends 22:00, starts 09:00 next day) + 30m break for 8h shift -> 0 violations
  const compliantPrev = [{ id: 51, shift_date: '2026-06-09', start_time: '14:00:00', end_time: '22:00:00' }];
  const vOk = checkArbZG({ shift_date: '2026-06-10', start_time: '09:00', end_time: '17:00', break_minutes: 30 }, compliantPrev);
  assert.equal(vOk.length, 0);
});

// ── 10. ArbZG Override + AuditLog Integration in createShift ──
test('shiftController.createShift: returns 422 ARBZG_WARNING without override and logs AuditLog on override', async () => {
  const origFindById = User.findById;
  const origFindAdj = Shift.findAdjacentByUser;
  const origFindLeave = LeaveRequest.findApprovedForUserOnDate;
  const origFindAvail = Availability.findForUserOnDate;
  const origTotalH = Shift.getTotalHoursByWeek;
  const origCreate = Shift.create;
  const origAudit = AuditLog.log;

  const auditEntries = [];

  try {
    User.findById = async () => ({ id: 5, name: 'Max', weekly_hours: 40 });
    Shift.findAdjacentByUser = async () => [];
    LeaveRequest.findApprovedForUserOnDate = async () => null;
    Availability.findForUserOnDate = async () => null;
    Shift.getTotalHoursByWeek = async () => 0;
    Shift.create = async () => 777;
    AuditLog.log = async (entry) => auditEntries.push(entry);

    let statusCode = null;
    let body = null;
    const res = {
      status(code) { statusCode = code; return { json(b) { body = b; } }; },
      json(b) { body = b; },
    };

    // Without override -> 422 ARBZG_WARNING
    await shiftController.createShift(
      {
        body: { user_id: 5, shift_date: '2026-06-10', start_time: '08:00', end_time: '16:00', break_minutes: 0 },
        user: { id: 1, username: 'admin', role: 'admin' },
      },
      res
    );
    assert.equal(statusCode, 422);
    assert.equal(body.code, 'ARBZG_WARNING');
    assert.equal(auditEntries.length, 0);

    // With explicit override -> 201 + AuditLog with is_override=true
    await shiftController.createShift(
      {
        body: {
          user_id: 5,
          shift_date: '2026-06-10',
          start_time: '08:00',
          end_time: '16:00',
          break_minutes: 0,
          arbzg_override: true,
          override_reason: 'Notfall-Vertretung',
        },
        user: { id: 1, username: 'admin', role: 'admin' },
      },
      res
    );
    assert.equal(statusCode, 201);
    assert.equal(body.arbzgOverridden, true);
    assert.equal(auditEntries.length, 1);
    assert.equal(auditEntries[0].is_override, true);
    assert.equal(auditEntries[0].action, 'SHIFT_CREATED');
  } finally {
    User.findById = origFindById;
    Shift.findAdjacentByUser = origFindAdj;
    LeaveRequest.findApprovedForUserOnDate = origFindLeave;
    Availability.findForUserOnDate = origFindAvail;
    Shift.getTotalHoursByWeek = origTotalH;
    Shift.create = origCreate;
    AuditLog.log = origAudit;
  }
});

// ── 11. RFC 5545 .ics Generator & Token Security ──
test('icsGenerator & calendarController: generates valid overnight .ics and rejects invalid tokens', async () => {
  const ics = generateIcs('Max, Müller', [
    { id: 101, shift_date: '2026-06-10', start_time: '22:00:00', end_time: '06:00:00', break_minutes: 30, notes: 'Nacht; Lager' },
  ]);
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('DTSTART;TZID=Europe/Berlin:20260610T220000'));
  assert.ok(ics.includes('DTEND;TZID=Europe/Berlin:20260611T060000'));
  assert.ok(ics.includes('Nacht\\; Lager'));
  assert.ok(ics.includes('END:VCALENDAR'));

  let statusCode = null;
  const res = {
    status(c) { statusCode = c; return { type() { return { send() {} }; } }; },
  };
  await calendarController.getCalendarFeed({ params: { token: '12345.ics' } }, res);
  assert.equal(statusCode, 404);
});

// ── 12. Availability Upsert & Soft Warning in createShift ──
test('availabilityController.upsertAvailability: saves limited window and rejects identical times', async () => {
  const origUpsert = Availability.upsert;
  let savedPayload = null;

  try {
    Availability.upsert = async (p) => { savedPayload = p; };

    let statusCode = 200;
    let body = null;
    const res = {
      status(c) { statusCode = c; return { json(b) { body = b; } }; },
      json(b) { body = b; },
    };

    // Identical start/end time on limited -> 400
    await availabilityController.upsertAvailability(
      {
        body: { avail_date: '2026-06-20', status: 'limited', start_time: '09:00', end_time: '09:00', note: '' },
        user: { id: 5, role: 'employee' },
      },
      res
    );
    assert.equal(statusCode, 400);

    // Valid limited availability -> saved
    statusCode = 200;
    await availabilityController.upsertAvailability(
      {
        body: { avail_date: '2026-06-20', status: 'limited', start_time: '08:00', end_time: '14:00', note: 'Nur vormittags' },
        user: { id: 5, role: 'employee' },
      },
      res
    );
    assert.equal(statusCode, 200);
    assert.equal(savedPayload.status, 'limited');
    assert.equal(savedPayload.start_time, '08:00:00');
    assert.equal(savedPayload.end_time, '14:00:00');
    assert.equal(savedPayload.note, 'Nur vormittags');
  } finally {
    Availability.upsert = origUpsert;
  }
});

test('shiftController.createShift: allows saving over unavailable day with clear soft warning', async () => {
  const origFindById = User.findById;
  const origFindAdj = Shift.findAdjacentByUser;
  const origFindLeave = LeaveRequest.findApprovedForUserOnDate;
  const origFindAvail = Availability.findForUserOnDate;
  const origTotalH = Shift.getTotalHoursByWeek;
  const origCreate = Shift.create;
  const origAudit = AuditLog.log;

  try {
    User.findById = async () => ({ id: 5, name: 'Max', weekly_hours: 40 });
    Shift.findAdjacentByUser = async () => [];
    LeaveRequest.findApprovedForUserOnDate = async () => null;
    Availability.findForUserOnDate = async () => ({ status: 'unavailable', note: 'Arzttermin' });
    Shift.getTotalHoursByWeek = async () => 0;
    Shift.create = async () => 888;
    AuditLog.log = async () => {};

    let statusCode = null;
    let body = null;
    const res = {
      status(c) { statusCode = c; return { json(b) { body = b; } }; },
      json(b) { body = b; },
    };

    await shiftController.createShift(
      {
        body: { user_id: 5, shift_date: '2026-06-20', start_time: '08:00', end_time: '12:00', break_minutes: 0 },
        user: { id: 1, username: 'admin', role: 'admin' },
      },
      res
    );

    assert.equal(statusCode, 201);
    assert.ok(body.warning && body.warning.includes('Nicht verfügbar'));
    assert.ok(body.warning.includes('Arzttermin'));
  } finally {
    User.findById = origFindById;
    Shift.findAdjacentByUser = origFindAdj;
    LeaveRequest.findApprovedForUserOnDate = origFindLeave;
    Availability.findForUserOnDate = origFindAvail;
    Shift.getTotalHoursByWeek = origTotalH;
    Shift.create = origCreate;
    AuditLog.log = origAudit;
  }
});

// ── 13. Swap Target Evaluation (Free/Busy, 11h Rest & Combined Daily Hours) ──
test('swapController.evaluateSwapTarget: detects same-day shifts, 11h rest violation, and combined >10h', async () => {
  const origFindAdj = Shift.findAdjacentByUser;
  const origFindLeave = LeaveRequest.findApprovedForUserOnDate;
  const origFindAvail = Availability.findForUserOnDate;

  try {
    // Target worked until 22:00 previous day (only 9h rest before 07:00) AND already has 15:00-20:00 same day (6.5h + 5h = 11.5h > 10h)
    Shift.findAdjacentByUser = async () => [
      { id: 301, shift_date: '2026-06-14', start_time: '14:00:00', end_time: '22:00:00', break_minutes: 30 },
      { id: 302, shift_date: '2026-06-15', start_time: '15:00:00', end_time: '20:00:00', break_minutes: 0 },
    ];
    LeaveRequest.findApprovedForUserOnDate = async () => null;
    Availability.findForUserOnDate = async () => ({ status: 'limited', start_time: '08:00:00', end_time: '14:00:00', note: 'Nur vormittags' });

    const assessment = await swapController.evaluateSwapTarget(
      { id: 10, shift_id: 99, shift_date: '2026-06-15', start_time: '07:00:00', end_time: '14:00:00', break_minutes: 30 },
      8
    );

    assert.equal(assessment.is_free_on_day, false);
    assert.equal(assessment.same_day_shifts.length, 1);
    assert.equal(assessment.adjacent_shifts.length, 1);
    assert.equal(assessment.overlap, null);
    assert.ok(assessment.arbzg_violations.some((v) => v.rule === 'ARBZG_REST_11H'));
    assert.ok(assessment.arbzg_violations.some((v) => v.rule === 'ARBZG_DAILY_COMBINED_10H'));
    assert.equal(assessment.can_approve_cleanly, false);
  } finally {
    Shift.findAdjacentByUser = origFindAdj;
    LeaveRequest.findApprovedForUserOnDate = origFindLeave;
    Availability.findForUserOnDate = origFindAvail;
  }
});

test('swapController.reviewSwap: returns 422 ARBZG_WARNING on 11h rest violation and allows audited override', async () => {
  const origSwapFind = ShiftSwap.findById;
  const origApproveTx = ShiftSwap.approveAndReassignTx;
  const origFindLeave = LeaveRequest.findApprovedForUserOnDate;
  const origFindAdj = Shift.findAdjacentByUser;
  const origFindAvail = Availability.findForUserOnDate;
  const origAudit = AuditLog.log;
  const origNotif = Notification.create;

  const auditEntries = [];

  try {
    ShiftSwap.findById = async () => ({
      id: 42,
      shift_id: 99,
      requester_id: 2,
      target_user_id: 8,
      shift_date: '2026-06-15',
      start_time: '06:00:00',
      end_time: '14:00:00',
      break_minutes: 30,
    });
    LeaveRequest.findApprovedForUserOnDate = async () => null;
    // Target worked until 22:00 previous evening -> only 8h rest!
    Shift.findAdjacentByUser = async () => [
      { id: 501, shift_date: '2026-06-14', start_time: '14:00:00', end_time: '22:00:00', break_minutes: 30 },
    ];
    Availability.findForUserOnDate = async () => null;
    ShiftSwap.approveAndReassignTx = async () => {};
    AuditLog.log = async (entry) => auditEntries.push(entry);
    Notification.create = async () => {};

    let statusCode = null;
    let body = null;
    const res = {
      status(c) { statusCode = c; return { json(b) { body = b; } }; },
      json(b) { statusCode = 200; body = b; },
    };

    // Without override -> 422 ARBZG_WARNING
    await swapController.reviewSwap(
      { params: { id: 42 }, body: { status: 'approved', target_user_id: 8 }, user: { id: 1, username: 'admin' } },
      res
    );
    assert.equal(statusCode, 422);
    assert.equal(body.code, 'ARBZG_WARNING');
    assert.ok(body.violations.some((v) => v.rule === 'ARBZG_REST_11H'));
    assert.equal(auditEntries.length, 0);

    // With explicit override_arbzg -> 200 + AuditLog with is_override=true
    await swapController.reviewSwap(
      { params: { id: 42 }, body: { status: 'approved', target_user_id: 8, override_arbzg: true }, user: { id: 1, username: 'admin' } },
      res
    );
    assert.equal(statusCode, 200);
    assert.equal(auditEntries.length, 1);
    assert.equal(auditEntries[0].is_override, true);
    assert.equal(auditEntries[0].action, 'SWAP_APPROVED');
  } finally {
    ShiftSwap.findById = origSwapFind;
    ShiftSwap.approveAndReassignTx = origApproveTx;
    LeaveRequest.findApprovedForUserOnDate = origFindLeave;
    Shift.findAdjacentByUser = origFindAdj;
    Availability.findForUserOnDate = origFindAvail;
    AuditLog.log = origAudit;
    Notification.create = origNotif;
  }
});

// ── 14. BUG-002: Overnight limited availability warning & unified checkArbZG daily >10h ──
test('BUG-002: overnight shift triggers limited availability warning and checkArbZG flags combined >10h', async () => {
  const origFindById = User.findById;
  const origFindAdj = Shift.findAdjacentByUser;
  const origFindLeave = LeaveRequest.findApprovedForUserOnDate;
  const origFindAvail = Availability.findForUserOnDate;
  const origTotalH = Shift.getTotalHoursByWeek;
  const origCreate = Shift.create;
  const origAudit = AuditLog.log;

  try {
    // 1. Unified checkArbZG catches combined >10h net across two same-day shifts
    const combinedViolations = checkArbZG(
      { shift_date: '2026-06-18', start_time: '14:00', end_time: '20:00', break_minutes: 0 },
      [{ id: 701, shift_date: '2026-06-18', start_time: '06:00:00', end_time: '12:00:00', break_minutes: 0 }]
    );
    assert.ok(combinedViolations.some((v) => v.rule === 'ARBZG_DAILY_COMBINED_10H'));

    // 2. Overnight shift 22:00-06:00 vs limited availability 08:00-23:00 must emit warning
    User.findById = async () => ({ id: 5, name: 'Max', weekly_hours: 40 });
    Shift.findAdjacentByUser = async () => [];
    LeaveRequest.findApprovedForUserOnDate = async () => null;
    Availability.findForUserOnDate = async () => ({
      status: 'limited',
      start_time: '08:00:00',
      end_time: '23:00:00',
    });
    Shift.getTotalHoursByWeek = async () => 0;
    Shift.create = async () => 901;
    AuditLog.log = async () => {};

    let statusCode = null;
    let body = null;
    const res = {
      status(c) { statusCode = c; return { json(b) { body = b; } }; },
      json(b) { body = b; },
    };

    await shiftController.createShift(
      {
        body: { user_id: 5, shift_date: '2026-06-18', start_time: '22:00', end_time: '06:00', break_minutes: 30 },
        user: { id: 1, username: 'admin', role: 'admin' },
      },
      res
    );

    assert.equal(statusCode, 201);
    assert.ok(body.warning && body.warning.includes('eingeschränkt verfügbar'));
  } finally {
    User.findById = origFindById;
    Shift.findAdjacentByUser = origFindAdj;
    LeaveRequest.findApprovedForUserOnDate = origFindLeave;
    Availability.findForUserOnDate = origFindAvail;
    Shift.getTotalHoursByWeek = origTotalH;
    Shift.create = origCreate;
    AuditLog.log = origAudit;
  }
});

// ── 15. BUG-001: Duplicate swap approval & changed shift owner return 409 Conflict ──
test('BUG-001: swapController.reviewSwap rejects already-approved swap and changed shift owner with 409', async () => {
  const origSwapFind = ShiftSwap.findById;

  try {
    let statusCode = null;
    let body = null;
    const res = {
      status(c) { statusCode = c; return { json(b) { body = b; } }; },
      json(b) { statusCode = 200; body = b; },
    };

    // Case 1: Already approved -> 409 SWAP_ALREADY_APPROVED
    ShiftSwap.findById = async () => ({
      id: 55,
      shift_id: 99,
      shift_owner_id: 2,
      requester_id: 2,
      target_user_id: 8,
      status: 'approved',
      shift_date: '2026-06-18',
      start_time: '08:00:00',
      end_time: '16:00:00',
    });
    await swapController.reviewSwap(
      { params: { id: 55 }, body: { status: 'approved', target_user_id: 8 }, user: { id: 1, username: 'admin' } },
      res
    );
    assert.equal(statusCode, 409);
    assert.equal(body.code, 'SWAP_ALREADY_APPROVED');

    // Case 2: Shift owner changed since request -> 409 SHIFT_OWNER_CHANGED
    statusCode = null;
    body = null;
    ShiftSwap.findById = async () => ({
      id: 56,
      shift_id: 99,
      shift_owner_id: 9,
      requester_id: 2,
      target_user_id: 8,
      status: 'pending',
      shift_date: '2026-06-18',
      start_time: '08:00:00',
      end_time: '16:00:00',
    });
    await swapController.reviewSwap(
      { params: { id: 56 }, body: { status: 'approved', target_user_id: 8 }, user: { id: 1, username: 'admin' } },
      res
    );
    assert.equal(statusCode, 409);
    assert.equal(body.code, 'SHIFT_OWNER_CHANGED');
  } finally {
    ShiftSwap.findById = origSwapFind;
  }
});

// ── 16. REL-001: /api/health verifies DB connectivity (200 up / 503 down) ──
test('REL-001: healthCheck returns 200 when DB responds and 503 when DB is unreachable', async () => {
  const origExecute = db.pool.execute;

  try {
    let statusCode = 200;
    let body = null;
    const res = {
      status(c) { statusCode = c; return { json(b) { body = b; } }; },
      json(b) { statusCode = 200; body = b; },
    };

    db.pool.execute = async () => [[{ 1: 1 }]];
    await healthCheck({}, res);
    assert.equal(statusCode, 200);
    assert.equal(body.status, 'ok');
    assert.equal(body.db, 'up');

    db.pool.execute = async () => { throw new Error('ECONNREFUSED'); };
    await healthCheck({}, res);
    assert.equal(statusCode, 503);
    assert.equal(body.status, 'error');
    assert.equal(body.db, 'down');
  } finally {
    db.pool.execute = origExecute;
  }
});
