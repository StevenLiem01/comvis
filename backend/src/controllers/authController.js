const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const result = await db.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = result.rows[0];

    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ message: 'Email atau password salah' });
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role, factory_id: user.factory_id },
      process.env.JWT_SECRET,
      { expiresIn: '24h' }
    );

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        factory_id: user.factory_id,
      },
    });
  } catch (err) {
    res.status(500).json({ message: 'Gagal login', error: err.message });
  }
};

exports.getUsers = async (req, res) => {
  try {
    const result = await db.query('SELECT id, name, email, role, factory_id, created_at FROM users ORDER BY id ASC');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ message: 'Gagal mengambil daftar pengguna', error: err.message });
  }
};

exports.createUser = async (req, res) => {
  try {
    const { name, email, password, role } = req.body;
    if (!name || !email || !password || !role) {
      return res.status(400).json({ message: 'Semua field wajib diisi' });
    }
    const allowedRoles = ['Admin', 'Operator', 'Factory Manager'];
    if (!allowedRoles.includes(role)) {
      return res.status(400).json({ message: 'Role tidak valid' });
    }
    const hash = await bcrypt.hash(password, 10);
    const factoryId = req.user.factory_id || 1;
    const result = await db.query(
      'INSERT INTO users (name, email, password_hash, role, factory_id) VALUES ($1, $2, $3, $4, $5) RETURNING id, name, email, role, factory_id',
      [name.trim(), email.trim().toLowerCase(), hash, role, factoryId]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Gagal membuat akun pengguna', error: err.message });
  }
};

exports.deleteUser = async (req, res) => {
  try {
    const { id } = req.params;
    if (Number(id) === req.user.id) {
      return res.status(400).json({ message: 'Tidak dapat menghapus akun sendiri' });
    }
    await db.query('DELETE FROM users WHERE id = $1', [id]);
    res.json({ message: 'Pengguna dihapus' });
  } catch (err) {
    res.status(500).json({ message: 'Gagal menghapus pengguna', error: err.message });
  }
};