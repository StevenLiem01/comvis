const router = require('express').Router();
const trayController = require('../controllers/trayController');
const { authenticateToken, authorizeOperator } = require('../middleware/authMiddleware');

router.get('/', authenticateToken, trayController.getTrays);
router.post('/', authenticateToken, authorizeOperator, trayController.createTray);

module.exports = router;