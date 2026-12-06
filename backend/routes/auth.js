const router = require('express').Router();
const { login, getMe } = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const { loginRules } = require('../middleware/validate');

router.post('/login', loginRules, login);
router.get('/me', protect, getMe);

module.exports = router;
