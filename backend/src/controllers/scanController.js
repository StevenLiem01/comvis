const fs = require('fs');
const axios = require('axios');
const FormData = require('form-data');
const db = require('../config/db');

exports.previewFrame = async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'Frame kamera wajib diunggah' });
  }

  const confThresh = req.body.conf_thresh === undefined ? 0.50 : Number(req.body.conf_thresh);
  if (!Number.isFinite(confThresh) || confThresh < 0.10 || confThresh > 0.95) {
    return res.status(400).json({ message: 'conf_thresh harus berada di antara 0.10 dan 0.95' });
  }

  try {
    const formData = new FormData();
    formData.append('file', req.file.buffer, {
      filename: req.file.originalname || 'camera-frame.jpg',
      contentType: req.file.mimetype,
    });
    formData.append('tray_id', 'LIVE');
    formData.append('conf_thresh', String(confThresh));

    const aiRes = await axios.post(`${process.env.AI_SERVICE_URL}/predict`, formData, {
      headers: formData.getHeaders(),
      timeout: 15000,
    });

    res.json(aiRes.data);
  } catch (err) {
    const upstreamError = err.response && err.response.data;
    const status = err.response && err.response.status >= 400 && err.response.status < 500
      ? err.response.status
      : 502;
    res.status(status).json({
      message: 'Gagal menganalisis frame kamera',
      error: (upstreamError && (upstreamError.detail || upstreamError.message)) || err.message,
    });
  }
};

exports.previewRgbFrame = async (req, res) => {
  const width = Number(req.headers['x-frame-width']);
  const height = Number(req.headers['x-frame-height']);
  const bytesPerRow = Number(req.headers['x-frame-bytes-per-row']);
  const pixelFormat = req.headers['x-frame-pixel-format'];
  const confThresh = Number(req.headers['x-confidence-threshold'] || 0.50);

  if (!Buffer.isBuffer(req.body)) {
    return res.status(400).json({ message: 'Data frame kamera wajib dikirim' });
  }
  if (![width, height, bytesPerRow].every(Number.isInteger)
    || width < 1 || width > 1280
    || height < 1 || height > 1280
    || bytesPerRow < width * 4
    || req.body.length !== bytesPerRow * height
    || req.body.length > 2 * 1024 * 1024) {
    return res.status(400).json({ message: 'Dimensi atau ukuran frame kamera tidak valid' });
  }
  if (pixelFormat !== 'rgb-bgra-8-bit') {
    return res.status(415).json({ message: `Format frame tidak didukung: ${pixelFormat || 'unknown'}` });
  }
  if (!Number.isFinite(confThresh) || confThresh < 0.10 || confThresh > 0.95) {
    return res.status(400).json({ message: 'conf_thresh harus berada di antara 0.10 dan 0.95' });
  }

  try {
    const aiRes = await axios.post(`${process.env.AI_SERVICE_URL}/predict/rgb`, req.body, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Frame-Width': String(width),
        'X-Frame-Height': String(height),
        'X-Frame-Bytes-Per-Row': String(bytesPerRow),
        'X-Frame-Pixel-Format': pixelFormat,
        'X-Confidence-Threshold': String(confThresh),
      },
      timeout: 15000,
      maxBodyLength: 2 * 1024 * 1024,
    });

    res.json(aiRes.data);
  } catch (err) {
    const upstreamError = err.response && err.response.data;
    const status = err.response && err.response.status >= 400 && err.response.status < 500
      ? err.response.status
      : 502;
    res.status(status).json({
      message: 'Gagal menganalisis frame kamera',
      error: (upstreamError && (upstreamError.detail || upstreamError.message)) || err.message,
    });
  }
};

exports.analyzeTray = async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'Gambar tray wajib diunggah' });
  }

  const trayCode = (req.body.tray_code || 'TR-001').toUpperCase();
  const confThresh = req.body.conf_thresh === undefined ? 0.50 : Number(req.body.conf_thresh);
  if (!Number.isFinite(confThresh) || confThresh < 0.10 || confThresh > 0.95) {
    return res.status(400).json({ message: 'conf_thresh harus berada di antara 0.10 dan 0.95' });
  }

  const client = await db.getClient();

  try {
    const formData = new FormData();
    formData.append('file', fs.createReadStream(req.file.path), req.file.filename);
    formData.append('tray_id', trayCode);
    formData.append('conf_thresh', String(confThresh));

    const aiRes = await axios.post(`${process.env.AI_SERVICE_URL}/predict`, formData, {
      headers: formData.getHeaders(),
      timeout: 60000,
    });

    const { model_name, image_size, detections, summary } = aiRes.data;

    await client.query('BEGIN');

    let trayResult = await client.query('SELECT id FROM trays WHERE tray_code = $1', [trayCode]);
    if (trayResult.rows.length === 0) {
      trayResult = await client.query(
        'INSERT INTO trays (tray_code, factory_id, description) VALUES ($1, $2, $3) RETURNING id',
        [trayCode, req.user.factory_id || 1, 'Auto-created from mobile scan']
      );
    }
    const trayId = trayResult.rows[0].id;

    const relativeImagePath = `/uploads/${req.file.filename}`;
    const scanResult = await client.query(
      `INSERT INTO scans (tray_id, operator_id, model_name, image_path, image_width, image_height, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'Pending Verification') RETURNING *`,
      [trayId, req.user.id, model_name, relativeImagePath, image_size.width, image_size.height]
    );
    const scan = scanResult.rows[0];

    const insertedDetections = [];
    for (const det of detections) {
      const detRes = await client.query(
        `INSERT INTO detections (scan_id, class_id, class_name, confidence, bbox_x1, bbox_y1, bbox_x2, bbox_y2, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE) RETURNING *`,
        [scan.id, det.class_id, det.class_name, det.confidence, det.bbox[0], det.bbox[1], det.bbox[2], det.bbox[3]]
      );
      insertedDetections.push(detRes.rows[0]);
    }

    const summaryRes = await client.query(
      `INSERT INTO scan_summaries (scan_id, bening_count, biru_count, hijau_count, kuning_count, putih_count, total_bottles)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [scan.id, summary.bening, summary.biru, summary.hijau, summary.kuning, summary.putih, summary.total_bottles]
    );

    await client.query('COMMIT');

    res.status(201).json({
      scan: { ...scan, tray_code: trayCode },
      detections: insertedDetections,
      summary: summaryRes.rows[0],
      verifications: [],
    });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ message: 'Gagal memproses analisis tray', error: err.message });
  } finally {
    client.release();
  }
};

exports.getScanHistory = async (req, res) => {
  try {
    const result = await db.query(`
      SELECT s.id, t.tray_code, s.model_name, s.image_path, s.status, s.scanned_at,
             u.name AS operator_name, ss.total_bottles,
             ss.bening_count, ss.biru_count, ss.hijau_count, ss.kuning_count, ss.putih_count
      FROM scans s
      JOIN trays t ON s.tray_id = t.id
      LEFT JOIN users u ON s.operator_id = u.id
      LEFT JOIN scan_summaries ss ON s.id = ss.scan_id
      ORDER BY s.scanned_at DESC
    `);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ message: 'Gagal mengambil riwayat scan', error: err.message });
  }
};

exports.getScanDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const scanRes = await db.query(`
      SELECT s.*, t.tray_code, u.name AS operator_name
      FROM scans s
      JOIN trays t ON s.tray_id = t.id
      LEFT JOIN users u ON s.operator_id = u.id
      WHERE s.id = $1
    `, [id]);

    if (scanRes.rows.length === 0) {
      return res.status(404).json({ message: 'Data scan tidak ditemukan' });
    }

    const detectionsRes = await db.query(
      'SELECT * FROM detections WHERE scan_id = $1 AND is_active = TRUE ORDER BY id ASC',
      [id]
    );
    const summaryRes = await db.query('SELECT * FROM scan_summaries WHERE scan_id = $1', [id]);
    const verificationsRes = await db.query(`
      SELECT v.*, u.name AS verifier_name
      FROM verifications v
      LEFT JOIN users u ON v.verified_by = u.id
      WHERE v.scan_id = $1
      ORDER BY v.verified_at DESC
    `, [id]);

    res.json({
      scan: scanRes.rows[0],
      detections: detectionsRes.rows,
      summary: summaryRes.rows[0],
      verifications: verificationsRes.rows,
    });
  } catch (err) {
    res.status(500).json({ message: 'Gagal mengambil detail scan', error: err.message });
  }
};