const router = require('express').Router();
const settingsController = require('../controllers/settingsController');
const { authenticateToken, authorizeOperator } = require('../middleware/authMiddleware');

router.get('/', authenticateToken, settingsController.getSettings);
router.put('/', authenticateToken, authorizeOperator, settingsController.updateSettings);

module.exports = router;