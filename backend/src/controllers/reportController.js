const db = require('../config/db');

exports.getDashboardStats = async (req, res) => {
  try {
    const overviewRes = await db.query(`
      SELECT
        COUNT(s.id)::int AS total_trays,
        COUNT(CASE WHEN s.status = 'Pending Verification' THEN 1 END)::int AS pending_count,
        COUNT(CASE WHEN s.status = 'Verified' THEN 1 END)::int AS verified_count,
        COALESCE(SUM(ss.total_bottles), 0)::int AS total_bottles,
        COALESCE(SUM(ss.bening_count), 0)::int AS bening,
        COALESCE(SUM(ss.biru_count), 0)::int AS biru,
        COALESCE(SUM(ss.hijau_count), 0)::int AS hijau,
        COALESCE(SUM(ss.kuning_count), 0)::int AS kuning,
        COALESCE(SUM(ss.putih_count), 0)::int AS putih
      FROM scans s
      LEFT JOIN scan_summaries ss ON s.id = ss.scan_id
    `);

    const dailyRes = await db.query(`
      SELECT
        TO_CHAR(s.scanned_at, 'YYYY-MM-DD') AS scan_date,
        COUNT(s.id)::int AS tray_count,
        COALESCE(SUM(ss.total_bottles), 0)::int AS total_bottles,
        COALESCE(SUM(ss.bening_count), 0)::int AS bening,
        COALESCE(SUM(ss.biru_count), 0)::int AS biru,
        COALESCE(SUM(ss.hijau_count), 0)::int AS hijau,
        COALESCE(SUM(ss.kuning_count), 0)::int AS kuning,
        COALESCE(SUM(ss.putih_count), 0)::int AS putih
      FROM scans s
      LEFT JOIN scan_summaries ss ON s.id = ss.scan_id
      GROUP BY TO_CHAR(s.scanned_at, 'YYYY-MM-DD')
      ORDER BY scan_date DESC
      LIMIT 14
    `);

    const recentRes = await db.query(`
      SELECT s.id, t.tray_code, s.status, s.scanned_at, u.name AS operator_name,
             COALESCE(ss.total_bottles, 0)::int AS total_bottles
      FROM scans s
      JOIN trays t ON s.tray_id = t.id
      LEFT JOIN users u ON s.operator_id = u.id
      LEFT JOIN scan_summaries ss ON s.id = ss.scan_id
      ORDER BY s.scanned_at DESC
      LIMIT 5
    `);

    res.json({
      overview: overviewRes.rows[0],
      daily: dailyRes.rows,
      recent: recentRes.rows,
    });
  } catch (err) {
    res.status(500).json({ message: 'Gagal mengambil statistik dashboard', error: err.message });
  }
};

exports.exportCsv = async (req, res) => {
  try {
    const result = await db.query(`
      SELECT s.id, t.tray_code, s.scanned_at, s.model_name, s.status,
             u.name AS operator_name,
             ss.bening_count, ss.biru_count, ss.hijau_count, ss.kuning_count, ss.putih_count, ss.total_bottles
      FROM scans s
      JOIN trays t ON s.tray_id = t.id
      LEFT JOIN users u ON s.operator_id = u.id
      LEFT JOIN scan_summaries ss ON s.id = ss.scan_id
      ORDER BY s.scanned_at DESC
    `);

    const headers = 'Scan ID,Tray Code,Scanned At,Model,Status,Operator,Bening,Biru,Hijau,Kuning,Putih,Total Bottles';
    const rows = result.rows.map((r) => [
      r.id,
      r.tray_code,
      new Date(r.scanned_at).toISOString(),
      r.model_name,
      r.status,
      `"${(r.operator_name || '-').replace(/"/g, '""')}"`,
      r.bening_count ?? 0,
      r.biru_count ?? 0,
      r.hijau_count ?? 0,
      r.kuning_count ?? 0,
      r.putih_count ?? 0,
      r.total_bottles ?? 0,
    ].join(','));

    const csv = [headers, ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="bottlevision_report.csv"');
    res.send(csv);
  } catch (err) {
    res.status(500).json({ message: 'Gagal mengekspor CSV', error: err.message });
  }
};