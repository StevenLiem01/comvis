const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const authRoutes = require('./routes/authRoutes');
const trayRoutes = require('./routes/trayRoutes');
const scanRoutes = require('./routes/scanRoutes');
const reportRoutes = require('./routes/reportRoutes');
const settingsRoutes = require('./routes/settingsRoutes');

const app = express();

app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'Bottlix Backend API' });
});

[
  ['/api/auth', authRoutes],
  ['/api/trays', trayRoutes],
  ['/api/scans', scanRoutes],
  ['/api/reports', reportRoutes],
  ['/api/settings', settingsRoutes],
].forEach(([path, router]) => app.use(path, router));

app.use((err, req, res, next) => {
  console.error('Backend Error:', err);
  res.status(err.status || 500).json({ message: err.message || 'Server error' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Bottlix Backend running on http://0.0.0.0:${PORT}`);
});