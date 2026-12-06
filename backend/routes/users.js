const router = require('express').Router();
const c = require('../controllers/userController');
const { protect } = require('../middleware/auth');
const { adminOnly } = require('../middleware/roleCheck');
const {
  createUserRules,
  updateUserRules,
  sortOrderRules,
  balanceRules,
  changePasswordRules,
  idParamRule,
} = require('../middleware/validate');

router.get('/', protect, adminOnly, c.getAllUsers);
router.post('/', protect, adminOnly, createUserRules, c.createUser);
router.put('/sort-order', protect, adminOnly, sortOrderRules, c.updateSortOrder);
router.put('/:id', protect, adminOnly, updateUserRules, c.updateUser);
router.put('/:id/balance', protect, adminOnly, balanceRules, c.updateBalance);
router.put('/:id/password', protect, changePasswordRules, c.changePassword);
router.delete('/:id', protect, adminOnly, idParamRule, c.deleteUser);

module.exports = router;
