const { pool } = require('../config/database');

const AuditLog = {
  createTable: async () => {
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id          INT AUTO_INCREMENT PRIMARY KEY,
        actor_id    INT NULL,
        actor_name  VARCHAR(100) NOT NULL DEFAULT 'System',
        action      VARCHAR(60) NOT NULL,
        entity_type VARCHAR(40) NOT NULL,
        entity_id   INT NULL,
        details     TEXT,
        is_override BOOLEAN NOT NULL DEFAULT FALSE,
        created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_audit_created (created_at),
        INDEX idx_audit_entity (entity_type, entity_id)
      )
    `);
  },

  log: async ({ actor_id = null, actor_name = 'System', action, entity_type, entity_id = null, details = null, is_override = false }) => {
    try {
      const serialized = details && typeof details !== 'string' ? JSON.stringify(details) : details;
      await pool.execute(
        `INSERT INTO audit_logs (actor_id, actor_name, action, entity_type, entity_id, details, is_override)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [actor_id, actor_name, action, entity_type, entity_id, serialized, is_override ? 1 : 0]
      );
    } catch (err) {
      console.error('Protokoll-Schreibfehler:', err.message);
    }
  },

  findRecent: async (limit = 100) => {
    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 300);
    const [rows] = await pool.execute(
      `SELECT id, actor_id, actor_name, action, entity_type, entity_id, details, is_override, created_at
       FROM audit_logs
       ORDER BY created_at DESC, id DESC
       LIMIT ${safeLimit}`
    );
    return rows.map((r) => {
      let parsed = r.details;
      if (typeof r.details === 'string' && (r.details.startsWith('{') || r.details.startsWith('['))) {
        try {
          parsed = JSON.parse(r.details);
        } catch {
          // Rohstring belassen
        }
      }
      return { ...r, details: parsed };
    });
  },
};

module.exports = AuditLog;
