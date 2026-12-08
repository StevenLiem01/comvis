const router = require('express').Router();
const reportController = require('../controllers/reportController');
const { authenticateToken, authorizeOperator } = require('../middleware/authMiddleware');

router.get('/dashboard', authenticateToken, reportController.getDashboardStats);
router.get('/export/csv', authenticateToken, authorizeOperator, reportController.exportCsv);

module.exports = router;