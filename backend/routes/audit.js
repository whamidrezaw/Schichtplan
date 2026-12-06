const router = require('express').Router();
const AuditLog = require('../models/AuditLog');
const { protect } = require('../middleware/auth');
const { adminOnly } = require('../middleware/roleCheck');

router.get('/', protect, adminOnly, async (req, res) => {
  try {
    const logs = await AuditLog.findRecent(req.query.limit || 100);
    res.json(logs);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Serverfehler.' });
  }
});

module.exports = router;
