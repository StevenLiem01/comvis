const router = require('express').Router();
const trayController = require('../controllers/trayController');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

router.get('/', authenticateToken, trayController.getTrays);
router.post('/', authenticateToken, authorizeRoles('Admin'), trayController.createTray);

module.exports = router;