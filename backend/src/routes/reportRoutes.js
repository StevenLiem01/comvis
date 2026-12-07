const router = require('express').Router();
const reportController = require('../controllers/reportController');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

router.get('/dashboard', authenticateToken, reportController.getDashboardStats);
router.get('/export/csv', authenticateToken, authorizeRoles('Factory Manager', 'Admin'), reportController.exportCsv);

module.exports = router;