const db = require('../config/db');

exports.getTrays = async (req, res) => {
  try {
    const result = await db.query('SELECT * FROM trays ORDER BY tray_code ASC');
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ message: 'Gagal mengambil daftar tray', error: err.message });
  }
};

exports.createTray = async (req, res) => {
  try {
    const { tray_code, description } = req.body;
    const factoryId = req.user.factory_id || 1;
    const result = await db.query(
      'INSERT INTO trays (tray_code, factory_id, description) VALUES ($1, $2, $3) RETURNING *',
      [tray_code.toUpperCase(), factoryId, description || '']
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Gagal menambahkan tray', error: err.message });
  }
};