const router = require('express').Router();
const authController = require('../controllers/authController');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

router.post('/login', authController.login);
router.get('/users', authenticateToken, authorizeRoles('Admin'), authController.getUsers);
router.post('/users', authenticateToken, authorizeRoles('Admin'), authController.createUser);
router.delete('/users/:id', authenticateToken, authorizeRoles('Admin'), authController.deleteUser);

module.exports = router;