const db = require('../config/db');

const CLASS_MAP = { bening: 0, biru: 1, hijau: 2, kuning: 3, putih: 4 };

async function recalculateSummary(client, scanId) {
  const countsRes = await client.query(
    `SELECT class_name, COUNT(*)::int AS cnt
     FROM detections
     WHERE scan_id = $1 AND is_active = TRUE
     GROUP BY class_name`,
    [scanId]
  );

  const summary = { bening: 0, biru: 0, hijau: 0, kuning: 0, putih: 0 };
  for (const row of countsRes.rows) {
    summary[row.class_name] = row.cnt;
  }
  const total = Object.values(summary).reduce((a, b) => a + b, 0);

  const updated = await client.query(
    `UPDATE scan_summaries
     SET bening_count = $2, biru_count = $3, hijau_count = $4, kuning_count = $5, putih_count = $6,
         total_bottles = $7, updated_at = CURRENT_TIMESTAMP
     WHERE scan_id = $1 RETURNING *`,
    [scanId, summary.bening, summary.biru, summary.hijau, summary.kuning, summary.putih, total]
  );
  return updated.rows[0];
}

exports.correctDetection = async (req, res) => {
  const { id } = req.params;
  const { action_type, detection_id, new_class_name, bbox } = req.body;
  const client = await db.getClient();

  try {
    await client.query('BEGIN');

    if (action_type === 'DELETE' && detection_id) {
      const oldRes = await client.query(
        'SELECT * FROM detections WHERE id = $1 AND scan_id = $2 AND is_active = TRUE',
        [detection_id, id]
      );
      if (oldRes.rows.length > 0) {
        const old = oldRes.rows[0];
        await client.query('UPDATE detections SET is_active = FALSE WHERE id = $1', [detection_id]);
        await client.query(
          `INSERT INTO detection_corrections (scan_id, detection_id, corrected_by, action_type, old_class_name)
           VALUES ($1, $2, $3, 'DELETE', $4)`,
          [id, detection_id, req.user.id, old.class_name]
        );
      }
    } else if (action_type === 'UPDATE_CLASS' && detection_id && new_class_name) {
      const oldRes = await client.query(
        'SELECT * FROM detections WHERE id = $1 AND scan_id = $2 AND is_active = TRUE',
        [detection_id, id]
      );
      if (oldRes.rows.length > 0) {
        const old = oldRes.rows[0];
        await client.query('UPDATE detections SET is_active = FALSE WHERE id = $1', [detection_id]);
        await client.query(
          `INSERT INTO detections (scan_id, class_id, class_name, confidence, bbox_x1, bbox_y1, bbox_x2, bbox_y2, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)`,
          [
            id,
            CLASS_MAP[new_class_name],
            new_class_name,
            old.confidence,
            old.bbox_x1,
            old.bbox_y1,
            old.bbox_x2,
            old.bbox_y2,
          ]
        );
        await client.query(
          `INSERT INTO detection_corrections (scan_id, detection_id, corrected_by, action_type, old_class_name, new_class_name)
           VALUES ($1, $2, $3, 'UPDATE_CLASS', $4, $5)`,
          [id, detection_id, req.user.id, old.class_name, new_class_name]
        );
      }
    } else if (action_type === 'ADD' && new_class_name && Array.isArray(bbox) && bbox.length === 4) {
      const insRes = await client.query(
        `INSERT INTO detections (scan_id, class_id, class_name, confidence, bbox_x1, bbox_y1, bbox_x2, bbox_y2, is_active)
         VALUES ($1, $2, $3, 1.0000, $4, $5, $6, $7, TRUE) RETURNING *`,
        [id, CLASS_MAP[new_class_name], new_class_name, bbox[0], bbox[1], bbox[2], bbox[3]]
      );
      await client.query(
        `INSERT INTO detection_corrections (scan_id, detection_id, corrected_by, action_type, new_class_name, bbox_x1, bbox_y1, bbox_x2, bbox_y2)
         VALUES ($1, $2, $3, 'ADD', $4, $5, $6, $7, $8)`,
        [id, insRes.rows[0].id, req.user.id, new_class_name, bbox[0], bbox[1], bbox[2], bbox[3]]
      );
    }

    const updatedSummary = await recalculateSummary(client, id);
    await client.query('COMMIT');
    res.json({ message: 'Koreksi berhasil disimpan', summary: updatedSummary });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ message: 'Gagal menyimpan koreksi', error: err.message });
  } finally {
    client.release();
  }
};

exports.verifyScan = async (req, res) => {
  const { id } = req.params;
  const { status, notes } = req.body;
  const client = await db.getClient();

  try {
    await client.query('BEGIN');
    await client.query('UPDATE scans SET status = $1 WHERE id = $2', [status, id]);
    const verRes = await client.query(
      'INSERT INTO verifications (scan_id, verified_by, status, notes) VALUES ($1, $2, $3, $4) RETURNING *',
      [id, req.user.id, status, notes || '']
    );
    await client.query('COMMIT');
    res.json({ message: 'Status verifikasi diperbarui', verification: verRes.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ message: 'Gagal memverifikasi scan', error: err.message });
  } finally {
    client.release();
  }
};