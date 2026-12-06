const { pool } = require('../config/database');

const LeaveRequest = {
  createTable: async () => {
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS leave_requests (
        id            INT AUTO_INCREMENT PRIMARY KEY,
        user_id       INT NOT NULL,
        type          ENUM('urlaub', 'krank', 'sonderurlaub') NOT NULL DEFAULT 'urlaub',
        start_date    DATE NOT NULL,
        end_date      DATE NOT NULL,
        reason        VARCHAR(300),
        status        ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
        admin_comment VARCHAR(300),
        reviewed_by   INT NULL,
        created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
        INDEX idx_leave_user_status (user_id, status),
        INDEX idx_leave_dates (start_date, end_date)
      )
    `);
  },

  findAll: async ({ status } = {}) => {
    const where = status ? 'WHERE l.status = ?' : '';
    const params = status ? [status] : [];
    const [rows] = await pool.execute(
      `SELECT l.*, u.name AS user_name, u.employment_type, r.name AS reviewer_name
       FROM leave_requests l
       JOIN users u ON l.user_id = u.id
       LEFT JOIN users r ON l.reviewed_by = r.id
       ${where}
       ORDER BY FIELD(l.status, 'pending', 'approved', 'rejected'), l.start_date DESC`,
      params
    );
    return rows;
  },

  findByUser: async (userId) => {
    const [rows] = await pool.execute(
      `SELECT l.*, r.name AS reviewer_name
       FROM leave_requests l
       LEFT JOIN users r ON l.reviewed_by = r.id
       WHERE l.user_id = ?
       ORDER BY l.created_at DESC`,
      [userId]
    );
    return rows;
  },

  findApprovedByDateRange: async (start, end) => {
    const [rows] = await pool.execute(
      `SELECT l.*, u.name AS user_name
       FROM leave_requests l
       JOIN users u ON l.user_id = u.id
       WHERE l.status = 'approved'
         AND l.start_date <= ?
         AND l.end_date >= ?
       ORDER BY l.start_date ASC`,
      [end, start]
    );
    return rows;
  },

  findApprovedForUserOnDate: async (userId, dateStr) => {
    const [rows] = await pool.execute(
      `SELECT id, user_id, type, start_date, end_date, reason
       FROM leave_requests
       WHERE user_id = ?
         AND status = 'approved'
         AND start_date <= ?
         AND end_date >= ?
       LIMIT 1`,
      [userId, dateStr, dateStr]
    );
    return rows[0] || null;
  },

  findById: async (id) => {
    const [rows] = await pool.execute(
      `SELECT l.*, u.name AS user_name
       FROM leave_requests l
       JOIN users u ON l.user_id = u.id
       WHERE l.id = ?`,
      [id]
    );
    return rows[0] || null;
  },

  create: async ({ user_id, type, start_date, end_date, reason }) => {
    const [res] = await pool.execute(
      `INSERT INTO leave_requests (user_id, type, start_date, end_date, reason)
       VALUES (?, ?, ?, ?, ?)`,
      [user_id, type || 'urlaub', start_date, end_date, reason || null]
    );
    return res.insertId;
  },

  updateStatus: async (id, { status, admin_comment, reviewed_by }) => {
    await pool.execute(
      `UPDATE leave_requests SET status = ?, admin_comment = ?, reviewed_by = ? WHERE id = ?`,
      [status, admin_comment || null, reviewed_by, id]
    );
  },

  delete: async (id) => {
    await pool.execute('DELETE FROM leave_requests WHERE id = ?', [id]);
  },

  countPending: async () => {
    const [rows] = await pool.execute(`SELECT COUNT(*) AS cnt FROM leave_requests WHERE status = 'pending'`);
    return rows[0]?.cnt || 0;
  },
};

module.exports = LeaveRequest;
