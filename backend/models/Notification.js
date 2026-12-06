const { pool } = require('../config/database');

const Notification = {
  createTable: async () => {
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS notifications (
        id         INT AUTO_INCREMENT PRIMARY KEY,
        user_id    INT NOT NULL,
        title      VARCHAR(150) NOT NULL,
        message    VARCHAR(500) NOT NULL,
        type       ENUM('shift', 'leave', 'swap', 'info') NOT NULL DEFAULT 'info',
        is_read    BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        INDEX idx_notif_user_read (user_id, is_read, created_at)
      )
    `);
  },

  create: async ({ user_id, title, message, type = 'info' }) => {
    const [res] = await pool.execute(
      `INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)`,
      [user_id, title, message, type]
    );
    return res.insertId;
  },

  findByUser: async (userId, limit = 30) => {
    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 30, 1), 100);
    const [rows] = await pool.execute(
      `SELECT id, user_id, title, message, type, is_read, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC, id DESC
       LIMIT ${safeLimit}`,
      [userId]
    );
    return rows;
  },

  countUnread: async (userId) => {
    const [rows] = await pool.execute(
      `SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = FALSE`,
      [userId]
    );
    return rows[0]?.cnt || 0;
  },

  markRead: async (id, userId) => {
    await pool.execute(
      `UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?`,
      [id, userId]
    );
  },

  markAllRead: async (userId) => {
    await pool.execute(
      `UPDATE notifications SET is_read = TRUE WHERE user_id = ? AND is_read = FALSE`,
      [userId]
    );
  },
};

module.exports = Notification;
