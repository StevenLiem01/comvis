INSERT INTO factories (name, location)
VALUES ('Semarang Recycling Hub', 'Semarang, Central Java')
ON CONFLICT DO NOTHING;

INSERT INTO users (factory_id, name, email, password_hash, role)
VALUES
    (1, 'Admin BottleVision', 'admin@bottlevision.local', '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Admin'),
    (1, 'Operator Lapangan', 'operator@bottlevision.local', '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Operator'),
    (1, 'Factory Manager', 'manager@bottlevision.local', '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Factory Manager')
ON CONFLICT (email) DO NOTHING;

INSERT INTO trays (tray_code, factory_id, description)
VALUES
    ('TR-001', 1, 'Tray Jalur Sortir A1'),
    ('TR-002', 1, 'Tray Jalur Sortir A2'),
    ('TR-003', 1, 'Tray Jalur Sortir B1')
ON CONFLICT (tray_code) DO NOTHING;