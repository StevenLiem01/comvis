const express = require('express');
const router = express.Router();
const scanController = require('../controllers/scanController');
const verifyController = require('../controllers/verifyController');
const upload = require('../middleware/uploadMiddleware');
const { authenticateToken, authorizeOperator } = require('../middleware/authMiddleware');

router.post('/preview', authenticateToken, authorizeOperator, upload.memory.single('image'), scanController.previewFrame);
router.post('/preview/frame', authenticateToken, authorizeOperator, express.raw({ type: 'application/octet-stream', limit: '2mb' }), scanController.previewRgbFrame);
router.post('/analyze', authenticateToken, authorizeOperator, upload.single('image'), scanController.analyzeTray);
router.get('/', authenticateToken, scanController.getScanHistory);
router.get('/:id', authenticateToken, scanController.getScanDetail);
router.post('/:id/correct', authenticateToken, authorizeOperator, verifyController.correctDetection);
router.post('/:id/verify', authenticateToken, authorizeOperator, verifyController.verifyScan);

module.exports = router;