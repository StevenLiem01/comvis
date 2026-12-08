const jwt = require('jsonwebtoken');

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ message: 'Token autentikasi diperlukan' });

  jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ message: 'Token tidak valid atau kedaluwarsa' });
    req.user = user;
    next();
  });
}

function authorizeOperator(req, res, next) {
  if (!req.user || req.user.role !== 'Operator') {
    return res.status(403).json({ message: 'Akses hanya untuk operator' });
  }
  next();
}

module.exports = { authenticateToken, authorizeOperator };