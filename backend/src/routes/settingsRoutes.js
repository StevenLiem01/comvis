const router = require('express').Router();
const settingsController = require('../controllers/settingsController');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

router.get('/', authenticateToken, settingsController.getSettings);
router.put('/', authenticateToken, authorizeRoles('Admin'), settingsController.updateSettings);

module.exports = router;