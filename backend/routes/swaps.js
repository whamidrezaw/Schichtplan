const router = require('express').Router();
const c = require('../controllers/swapController');
const { protect } = require('../middleware/auth');
const { adminOnly } = require('../middleware/roleCheck');
const { createSwapRules, reviewStatusRules, idParamRule } = require('../middleware/validate');

router.get('/colleagues', protect, c.getColleagues);
router.get('/', protect, c.getSwaps);
router.get('/:id/check', protect, adminOnly, idParamRule, c.checkSwapTarget);
router.post('/', protect, createSwapRules, c.createSwap);
router.put('/:id/status', protect, adminOnly, reviewStatusRules, c.reviewSwap);
router.delete('/:id', protect, idParamRule, c.deleteSwap);

module.exports = router;
