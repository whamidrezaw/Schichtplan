const router = require('express').Router();
const c = require('../controllers/availabilityController');
const { protect } = require('../middleware/auth');
const { availabilityRules } = require('../middleware/validate');

router.get('/month', protect, c.getByMonth);
router.put('/', protect, availabilityRules, c.upsertAvailability);
router.delete('/:date', protect, c.deleteAvailability);

module.exports = router;
