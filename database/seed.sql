INSERT INTO factories (name, location)
SELECT 'Semarang Recycling Hub', 'Semarang, Central Java'
WHERE NOT EXISTS (
    SELECT 1 FROM factories WHERE name = 'Semarang Recycling Hub'
);

INSERT INTO users (factory_id, name, email, password_hash, role)
SELECT id, 'Operator Lapangan', 'operator@bottlix.local',
       '$2b$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', 'Operator'
FROM factories
WHERE name = 'Semarang Recycling Hub'
ON CONFLICT (email) DO NOTHING;

INSERT INTO trays (tray_code, factory_id, description)
SELECT seed.tray_code, factories.id, seed.description
FROM (VALUES
    ('TR-001', 'Tray Jalur Sortir A1'),
    ('TR-002', 'Tray Jalur Sortir A2'),
    ('TR-003', 'Tray Jalur Sortir B1')
) AS seed(tray_code, description)
CROSS JOIN factories
WHERE factories.name = 'Semarang Recycling Hub'
ON CONFLICT (tray_code) DO NOTHING;
