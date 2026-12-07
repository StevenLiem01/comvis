const db = require('../config/db');

const DEFAULT_CONFIG = {
  active_model: 'YOLOv8s',
  default_conf_thresh: 0.50,
  camera_position: 'Vertical Overhead (Top-Down)',
};

exports.getSettings = async (req, res) => {
  try {
    const factoryRes = await db.query('SELECT * FROM factories ORDER BY id ASC LIMIT 1');
    const factory = factoryRes.rows[0] || {
      id: 1,
      name: 'Main Recycling Facility',
      location: 'Semarang',
      active_model: DEFAULT_CONFIG.active_model,
      default_conf_thresh: DEFAULT_CONFIG.default_conf_thresh,
      camera_position: DEFAULT_CONFIG.camera_position,
    };
    res.json({
      factory,
      config: {
        active_model: factory.active_model || DEFAULT_CONFIG.active_model,
        default_conf_thresh: Number(factory.default_conf_thresh ?? DEFAULT_CONFIG.default_conf_thresh),
        camera_position: factory.camera_position || DEFAULT_CONFIG.camera_position,
      },
    });
  } catch (err) {
    res.status(500).json({ message: 'Gagal memuat pengaturan', error: err.message });
  }
};

exports.updateSettings = async (req, res) => {
  try {
    const { factory_name, factory_location, active_model, default_conf_thresh, camera_position } = req.body;
    const factoryRes = await db.query('SELECT * FROM factories ORDER BY id ASC LIMIT 1');
    const factory = factoryRes.rows[0];
    if (!factory) {
      return res.status(404).json({ message: 'Data pabrik tidak ditemukan' });
    }

    const confidence = default_conf_thresh === undefined
      ? Number(factory.default_conf_thresh ?? DEFAULT_CONFIG.default_conf_thresh)
      : Number(default_conf_thresh);
    if (!Number.isFinite(confidence) || confidence < 0.10 || confidence > 0.95) {
      return res.status(400).json({ message: 'default_conf_thresh harus berada di antara 0.10 dan 0.95' });
    }

    const result = await db.query(
      `UPDATE factories
       SET name = $2, location = $3, active_model = $4, default_conf_thresh = $5, camera_position = $6
       WHERE id = $1
       RETURNING *`,
      [
        factory.id,
        factory_name ? factory_name.trim() : factory.name,
        factory_location === undefined ? factory.location : factory_location,
        active_model === undefined ? factory.active_model : active_model,
        confidence,
        camera_position === undefined ? factory.camera_position : camera_position,
      ]
    );
    const updatedFactory = result.rows[0];

    res.json({
      message: 'Pengaturan berhasil diperbarui',
      config: {
        active_model: updatedFactory.active_model,
        default_conf_thresh: Number(updatedFactory.default_conf_thresh),
        camera_position: updatedFactory.camera_position,
      },
    });
  } catch (err) {
    res.status(500).json({ message: 'Gagal menyimpan pengaturan', error: err.message });
  }
};