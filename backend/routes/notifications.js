const router = require('express').Router();
const c = require('../controllers/notificationController');
const { protect } = require('../middleware/auth');
const { idParamRule } = require('../middleware/validate');

router.get('/', protect, c.getMyNotifications);
router.put('/read-all', protect, c.markAllAsRead);
router.put('/:id/read', protect, idParamRule, c.markAsRead);

module.exports = router;
