const router = require('express').Router();
const c = require('../controllers/leaveController');
const { protect } = require('../middleware/auth');
const { adminOnly } = require('../middleware/roleCheck');
const { createLeaveRules, reviewStatusRules, idParamRule } = require('../middleware/validate');

router.get('/month', protect, adminOnly, c.getApprovedByMonth);
router.get('/', protect, c.getLeaves);
router.post('/', protect, createLeaveRules, c.createLeave);
router.put('/:id/status', protect, adminOnly, reviewStatusRules, c.reviewLeave);
router.delete('/:id', protect, idParamRule, c.deleteLeave);

module.exports = router;
