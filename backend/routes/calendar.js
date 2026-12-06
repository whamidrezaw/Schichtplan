const router = require('express').Router();
const c = require('../controllers/calendarController');
const { protect } = require('../middleware/auth');

router.get('/token', protect, c.getMyCalendarToken);
router.post('/token/rotate', protect, c.rotateMyCalendarToken);
router.get('/feed/:token', c.getCalendarFeed);

module.exports = router;
