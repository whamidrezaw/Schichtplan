const router = require('express').Router();
const c = require('../controllers/shiftController');
const { protect } = require('../middleware/auth');
const { adminOnly } = require('../middleware/roleCheck');
const { createShiftRules, updateShiftRules, idParamRule } = require('../middleware/validate');

router.get('/month', protect, c.getByMonth);
router.get('/hours-summary', protect, adminOnly, c.getHoursSummary);
router.get('/', protect, c.getShifts);
router.post('/', protect, adminOnly, createShiftRules, c.createShift);
router.put('/:id', protect, adminOnly, updateShiftRules, c.updateShift);
router.delete('/:id', protect, adminOnly, idParamRule, c.deleteShift);
router.post('/notify', protect, adminOnly, c.notifyAll);
router.post('/copy-week', protect, adminOnly, c.copyWeek);

module.exports = router;
