const express = require('express');
const router = express.Router();
const scanController = require('../controllers/scanController');
const verifyController = require('../controllers/verifyController');
const upload = require('../middleware/uploadMiddleware');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

router.post('/preview', authenticateToken, authorizeRoles('Operator', 'Admin'), upload.memory.single('image'), scanController.previewFrame);
router.post('/preview/frame', authenticateToken, authorizeRoles('Operator', 'Admin'), express.raw({ type: 'application/octet-stream', limit: '2mb' }), scanController.previewRgbFrame);
router.post('/analyze', authenticateToken, authorizeRoles('Operator', 'Admin'), upload.single('image'), scanController.analyzeTray);
router.get('/', authenticateToken, scanController.getScanHistory);
router.get('/:id', authenticateToken, scanController.getScanDetail);
router.post('/:id/correct', authenticateToken, authorizeRoles('Operator', 'Admin'), verifyController.correctDetection);
router.post('/:id/verify', authenticateToken, authorizeRoles('Operator', 'Admin'), verifyController.verifyScan);

module.exports = router;