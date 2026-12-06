const { pool } = require('../config/database');

const Shift = {
  createTable: async () => {
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS shifts (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        user_id       INT NOT NULL,
        shift_date    DATE NOT NULL,
        start_time    TIME NOT NULL,
        end_time      TIME NOT NULL,
        break_minutes INT NOT NULL DEFAULT 0,
        notes         VARCHAR(255),
        created_by    INT NOT NULL,
        created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (created_by) REFERENCES users(id),
        INDEX idx_user_date (user_id, shift_date),
        INDEX idx_date (shift_date)
      )
    `);
  },

  // ── Alle Schichten in einem Datumsbereich (Admin) ──
  findAllByDateRange: async (start, end) => {
    const [rows] = await pool.execute(
      `SELECT s.*, u.name AS user_name, u.employment_type, u.weekly_hours
       FROM shifts s JOIN users u ON s.user_id = u.id
       WHERE s.shift_date BETWEEN ? AND ?
       ORDER BY s.shift_date, u.name, s.start_time`,
      [start, end]
    );
    return rows;
  },

  // ── Schichten eines Mitarbeiters in einem Datumsbereich ──
  findByUserAndDateRange: async (userId, start, end) => {
    const [rows] = await pool.execute(
      `SELECT s.*, u.name AS user_name
       FROM shifts s JOIN users u ON s.user_id = u.id
       WHERE s.user_id = ? AND s.shift_date BETWEEN ? AND ?
       ORDER BY s.shift_date, s.start_time`,
      [userId, start, end]
    );
    return rows;
  },

  // ── Wochenbereich (für Employee-Ansicht) ──
  findByUserAndWeek: async (userId, weekStart, weekEnd) => {
    const [rows] = await pool.execute(
      `SELECT s.*, u.name AS user_name
       FROM shifts s JOIN users u ON s.user_id = u.id
       WHERE s.user_id = ? AND s.shift_date BETWEEN ? AND ?
       ORDER BY s.shift_date, s.start_time`,
      [userId, weekStart, weekEnd]
    );
    return rows;
  },

  findAllByWeek: async (weekStart, weekEnd) => {
    const [rows] = await pool.execute(
      `SELECT s.*, u.name AS user_name, u.employment_type, u.weekly_hours
       FROM shifts s JOIN users u ON s.user_id = u.id
       WHERE s.shift_date BETWEEN ? AND ?
       ORDER BY s.shift_date, s.start_time`,
      [weekStart, weekEnd]
    );
    return rows;
  },

  // Schichten des Vortages, aktuellen Tages und Folgetages für Overlap-Check (inkl. Nachtschichten)
  findAdjacentByUser: async (userId, shiftDate) => {
    const [rows] = await pool.execute(
      `SELECT id, user_id, shift_date, start_time, end_time, break_minutes
       FROM shifts
       WHERE user_id = ?
         AND shift_date BETWEEN DATE_SUB(?, INTERVAL 1 DAY) AND DATE_ADD(?, INTERVAL 1 DAY)
       ORDER BY shift_date, start_time`,
      [userId, shiftDate, shiftDate]
    );
    return rows;
  },

  getTotalHoursByWeek: async (userId, weekStart, weekEnd, excludeShiftId = null) => {
    const durationExpr = `GREATEST(0, ((CASE WHEN TIME_TO_SEC(end_time) <= TIME_TO_SEC(start_time) THEN TIME_TO_SEC(end_time) + 86400 ELSE TIME_TO_SEC(end_time) END) - TIME_TO_SEC(start_time) - (break_minutes * 60)) / 3600)`;
    const sql = excludeShiftId
      ? `SELECT SUM(${durationExpr}) AS total
         FROM shifts WHERE user_id = ? AND shift_date BETWEEN ? AND ? AND id != ?`
      : `SELECT SUM(${durationExpr}) AS total
         FROM shifts WHERE user_id = ? AND shift_date BETWEEN ? AND ?`;
    const params = excludeShiftId
      ? [userId, weekStart, weekEnd, excludeShiftId]
      : [userId, weekStart, weekEnd];
    const [rows] = await pool.execute(sql, params);
    return parseFloat(rows[0]?.total) || 0;
  },

  create: async ({ user_id, shift_date, start_time, end_time, break_minutes, notes, created_by }) => {
    const [result] = await pool.execute(
      `INSERT INTO shifts (user_id,shift_date,start_time,end_time,break_minutes,notes,created_by)
       VALUES (?,?,?,?,?,?,?)`,
      [user_id, shift_date, start_time, end_time, break_minutes||0, notes||null, created_by]
    );
    return result.insertId;
  },

  update: async (id, { start_time, end_time, break_minutes, notes }) => {
    await pool.execute(
      `UPDATE shifts SET start_time=?,end_time=?,break_minutes=?,notes=? WHERE id=?`,
      [start_time, end_time, break_minutes||0, notes||null, id]
    );
  },

  delete: async (id) => { await pool.execute('DELETE FROM shifts WHERE id = ?', [id]); },

  findById: async (id) => {
    const [rows] = await pool.execute(
      'SELECT s.*,u.name AS user_name FROM shifts s JOIN users u ON s.user_id=u.id WHERE s.id=?', [id]
    );
    return rows[0] || null;
  },
};

module.exports = Shift;
