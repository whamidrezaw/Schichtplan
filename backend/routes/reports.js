const router = require('express').Router();
const c = require('../controllers/reportController');
const { protect } = require('../middleware/auth');
const { adminOnly } = require('../middleware/roleCheck');

router.get('/pending-count', protect, adminOnly, c.getPendingCount);
router.get('/monthly', protect, adminOnly, c.getMonthlyReport);

module.exports = router;
