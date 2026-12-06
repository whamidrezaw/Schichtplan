const { pool } = require('../config/database');

const Availability = {
  createTable: async () => {
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS availabilities (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        user_id    INT NOT NULL,
        avail_date DATE NOT NULL,
        status     ENUM('available', 'limited', 'unavailable') NOT NULL DEFAULT 'available',
        start_time TIME NULL,
        end_time   TIME NULL,
        note       VARCHAR(255) NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        UNIQUE KEY uq_user_avail_date (user_id, avail_date),
        INDEX idx_avail_date (avail_date)
      )
    `);
  },

  findByMonth: async (year, month, userId = null) => {
    const start = `${year}-${String(month).padStart(2, '0')}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const end = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    if (userId) {
      const [rows] = await pool.execute(
        `SELECT id, user_id, avail_date, status, start_time, end_time, note, updated_at
         FROM availabilities
         WHERE user_id = ? AND avail_date BETWEEN ? AND ?
         ORDER BY avail_date ASC`,
        [userId, start, end]
      );
      return rows;
    }

    const [rows] = await pool.execute(
      `SELECT a.id, a.user_id, u.name AS user_name, a.avail_date, a.status, a.start_time, a.end_time, a.note, a.updated_at
       FROM availabilities a
       JOIN users u ON a.user_id = u.id
       WHERE a.avail_date BETWEEN ? AND ?
       ORDER BY a.avail_date ASC, u.name ASC`,
      [start, end]
    );
    return rows;
  },

  findForUserOnDate: async (userId, dateStr) => {
    const [rows] = await pool.execute(
      `SELECT id, user_id, avail_date, status, start_time, end_time, note
       FROM availabilities
       WHERE user_id = ? AND avail_date = ?
       LIMIT 1`,
      [userId, dateStr]
    );
    return rows[0] || null;
  },

  upsert: async ({ user_id, avail_date, status, start_time = null, end_time = null, note = null }) => {
    await pool.execute(
      `INSERT INTO availabilities (user_id, avail_date, status, start_time, end_time, note)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         status = VALUES(status),
         start_time = VALUES(start_time),
         end_time = VALUES(end_time),
         note = VALUES(note)`,
      [user_id, avail_date, status, start_time, end_time, note]
    );
  },

  remove: async (userId, availDate) => {
    await pool.execute(
      `DELETE FROM availabilities WHERE user_id = ? AND avail_date = ?`,
      [userId, availDate]
    );
  },
};

module.exports = Availability;
