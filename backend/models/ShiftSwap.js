const { pool } = require('../config/database');

const ShiftSwap = {
  createTable: async () => {
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS shift_swaps (
        id             INT AUTO_INCREMENT PRIMARY KEY,
        shift_id       INT NOT NULL,
        requester_id   INT NOT NULL,
        target_user_id INT NULL,
        reason         VARCHAR(300),
        status         ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
        admin_comment  VARCHAR(300),
        reviewed_by    INT NULL,
        created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (shift_id) REFERENCES shifts(id) ON DELETE CASCADE,
        FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE SET NULL,
        FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
        INDEX idx_swap_status (status),
        INDEX idx_swap_requester (requester_id)
      )
    `);
  },

  findAll: async ({ status } = {}) => {
    const where = status ? 'WHERE sw.status = ?' : '';
    const params = status ? [status] : [];
    const [rows] = await pool.execute(
      `SELECT sw.*,
              s.shift_date, s.start_time, s.end_time, s.break_minutes, s.notes AS shift_notes,
              req.name AS requester_name,
              tgt.name AS target_user_name,
              rev.name AS reviewer_name
       FROM shift_swaps sw
       JOIN shifts s ON sw.shift_id = s.id
       JOIN users req ON sw.requester_id = req.id
       LEFT JOIN users tgt ON sw.target_user_id = tgt.id
       LEFT JOIN users rev ON sw.reviewed_by = rev.id
       ${where}
       ORDER BY FIELD(sw.status, 'pending', 'approved', 'rejected'), sw.created_at DESC`,
      params
    );
    return rows;
  },

  findByUser: async (userId) => {
    const [rows] = await pool.execute(
      `SELECT sw.*,
              s.shift_date, s.start_time, s.end_time, s.break_minutes,
              req.name AS requester_name,
              tgt.name AS target_user_name,
              rev.name AS reviewer_name
       FROM shift_swaps sw
       JOIN shifts s ON sw.shift_id = s.id
       JOIN users req ON sw.requester_id = req.id
       LEFT JOIN users tgt ON sw.target_user_id = tgt.id
       LEFT JOIN users rev ON sw.reviewed_by = rev.id
       WHERE sw.requester_id = ? OR sw.target_user_id = ?
       ORDER BY sw.created_at DESC`,
      [userId, userId]
    );
    return rows;
  },

  findById: async (id) => {
    const [rows] = await pool.execute(
      `SELECT sw.*, s.user_id AS shift_owner_id, s.shift_date, s.start_time, s.end_time, s.break_minutes
       FROM shift_swaps sw
       JOIN shifts s ON sw.shift_id = s.id
       WHERE sw.id = ?`,
      [id]
    );
    return rows[0] || null;
  },

  hasPendingForShift: async (shiftId) => {
    const [rows] = await pool.execute(
      `SELECT id FROM shift_swaps WHERE shift_id = ? AND status = 'pending' LIMIT 1`,
      [shiftId]
    );
    return rows.length > 0;
  },

  create: async ({ shift_id, requester_id, target_user_id, reason }) => {
    const [res] = await pool.execute(
      `INSERT INTO shift_swaps (shift_id, requester_id, target_user_id, reason)
       VALUES (?, ?, ?, ?)`,
      [shift_id, requester_id, target_user_id || null, reason || null]
    );
    return res.insertId;
  },

  updateStatus: async (id, { status, target_user_id, admin_comment, reviewed_by }) => {
    await pool.execute(
      `UPDATE shift_swaps
       SET status = ?, target_user_id = COALESCE(?, target_user_id), admin_comment = ?, reviewed_by = ?
       WHERE id = ?`,
      [status, target_user_id || null, admin_comment || null, reviewed_by, id]
    );
  },

  reassignShift: async (shiftId, newUserId) => {
    await pool.execute('UPDATE shifts SET user_id = ? WHERE id = ?', [newUserId, shiftId]);
  },

  // Atomare Transaktion: Schicht übertragen + Tauschanfrage genehmigen
  approveAndReassignTx: async (swapId, shiftId, targetUserId, adminComment, reviewedBy) => {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      // Feste Sperrreihenfolge: erst shift_swaps, dann shifts (verhindert Deadlocks)
      const [swapRows] = await conn.execute(
        'SELECT id, shift_id, requester_id, status FROM shift_swaps WHERE id = ? FOR UPDATE',
        [swapId]
      );
      if (!swapRows[0] || swapRows[0].status === 'approved') {
        const err = new Error('Tauschanfrage wurde bereits genehmigt.');
        err.code = 'SWAP_ALREADY_APPROVED';
        throw err;
      }
      const [shiftRows] = await conn.execute(
        'SELECT id, user_id FROM shifts WHERE id = ? FOR UPDATE',
        [shiftId]
      );
      if (!shiftRows[0] || parseInt(shiftRows[0].user_id, 10) !== parseInt(swapRows[0].requester_id, 10)) {
        const err = new Error('Die Schicht gehört nicht mehr dem Antragsteller.');
        err.code = 'SHIFT_OWNER_CHANGED';
        throw err;
      }
      await conn.execute('UPDATE shifts SET user_id = ? WHERE id = ?', [targetUserId, shiftId]);
      await conn.execute(
        `UPDATE shift_swaps
         SET status = 'approved', target_user_id = ?, admin_comment = ?, reviewed_by = ?
         WHERE id = ? AND status != 'approved'`,
        [targetUserId, adminComment || null, reviewedBy, swapId]
      );
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  },

  delete: async (id) => {
    await pool.execute('DELETE FROM shift_swaps WHERE id = ?', [id]);
  },

  countPending: async () => {
    const [rows] = await pool.execute(`SELECT COUNT(*) AS cnt FROM shift_swaps WHERE status = 'pending'`);
    return rows[0]?.cnt || 0;
  },
};

module.exports = ShiftSwap;
