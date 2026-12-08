const router = require('express').Router();
const authController = require('../controllers/authController');
const { authenticateToken, authorizeOperator } = require('../middleware/authMiddleware');

router.post('/login', authController.login);
router.get('/users', authenticateToken, authorizeOperator, authController.getUsers);
router.post('/users', authenticateToken, authorizeOperator, authController.createUser);
router.delete('/users/:id', authenticateToken, authorizeOperator, authController.deleteUser);

module.exports = router;