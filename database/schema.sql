CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS factories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    location VARCHAR(255),
    camera_config JSONB DEFAULT '{"resolution": "1920x1080", "orientation": "vertical"}'::jsonb,
    active_model VARCHAR(50) DEFAULT 'YOLOv8s',
    default_conf_thresh NUMERIC(3, 2) NOT NULL DEFAULT 0.50
        CHECK (default_conf_thresh BETWEEN 0.10 AND 0.95),
    camera_position VARCHAR(100) NOT NULL DEFAULT 'Vertical Overhead (Top-Down)',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE factories
    ADD COLUMN IF NOT EXISTS default_conf_thresh NUMERIC(3, 2) NOT NULL DEFAULT 0.50
        CHECK (default_conf_thresh BETWEEN 0.10 AND 0.95),
    ADD COLUMN IF NOT EXISTS camera_position VARCHAR(100) NOT NULL DEFAULT 'Vertical Overhead (Top-Down)';

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    factory_id INTEGER REFERENCES factories(id) ON DELETE SET NULL,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(120) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(30) NOT NULL CHECK (role = 'Operator'),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

UPDATE users SET role = 'Operator' WHERE role IS DISTINCT FROM 'Operator';
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role = 'Operator');

CREATE TABLE IF NOT EXISTS trays (
    id SERIAL PRIMARY KEY,
    tray_code VARCHAR(50) UNIQUE NOT NULL,
    factory_id INTEGER REFERENCES factories(id) ON DELETE CASCADE,
    description VARCHAR(255),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS scans (
    id SERIAL PRIMARY KEY,
    tray_id INTEGER NOT NULL REFERENCES trays(id) ON DELETE CASCADE,
    operator_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    model_name VARCHAR(50) NOT NULL DEFAULT 'YOLOv8s',
    image_path VARCHAR(255) NOT NULL,
    image_width INTEGER NOT NULL,
    image_height INTEGER NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'Pending Verification'
        CHECK (status IN ('Pending Verification', 'Verified', 'Needs Revision')),
    scanned_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS detections (
    id SERIAL PRIMARY KEY,
    scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    class_id INTEGER NOT NULL CHECK (class_id BETWEEN 0 AND 4),
    class_name VARCHAR(20) NOT NULL CHECK (class_name IN ('bening', 'biru', 'hijau', 'kuning', 'putih')),
    confidence NUMERIC(5, 4) NOT NULL,
    bbox_x1 INTEGER NOT NULL,
    bbox_y1 INTEGER NOT NULL,
    bbox_x2 INTEGER NOT NULL,
    bbox_y2 INTEGER NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS scan_summaries (
    id SERIAL PRIMARY KEY,
    scan_id INTEGER UNIQUE NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    bening_count INTEGER NOT NULL DEFAULT 0,
    biru_count INTEGER NOT NULL DEFAULT 0,
    hijau_count INTEGER NOT NULL DEFAULT 0,
    kuning_count INTEGER NOT NULL DEFAULT 0,
    putih_count INTEGER NOT NULL DEFAULT 0,
    total_bottles INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS verifications (
    id SERIAL PRIMARY KEY,
    scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    status VARCHAR(30) NOT NULL CHECK (status IN ('Verified', 'Needs Revision')),
    notes TEXT,
    verified_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS detection_corrections (
    id SERIAL PRIMARY KEY,
    scan_id INTEGER NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
    detection_id INTEGER REFERENCES detections(id) ON DELETE SET NULL,
    corrected_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action_type VARCHAR(20) NOT NULL CHECK (action_type IN ('ADD', 'UPDATE_CLASS', 'DELETE')),
    old_class_name VARCHAR(20),
    new_class_name VARCHAR(20),
    bbox_x1 INTEGER,
    bbox_y1 INTEGER,
    bbox_x2 INTEGER,
    bbox_y2 INTEGER,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);