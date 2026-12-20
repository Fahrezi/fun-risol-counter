INSERT INTO foods (id, name, price, icon)
SELECT 'bolu-ketan-hitam', 'Bolu Ketan Hitam', 5000, 'bolu-ketan'
WHERE NOT EXISTS (SELECT 1 FROM foods WHERE lower(name) = lower('Bolu Ketan Hitam'));

INSERT INTO foods (id, name, price, icon)
SELECT 'dadar-gulung', 'Dadar Gulung', 2500, 'dadar-gulung'
WHERE NOT EXISTS (SELECT 1 FROM foods WHERE lower(name) = lower('Dadar Gulung'));

INSERT INTO foods (id, name, price, icon)
SELECT 'kue-lumpur', 'Kue Lumpur', 2500, 'kue-lumpur'
WHERE NOT EXISTS (SELECT 1 FROM foods WHERE lower(name) = lower('Kue Lumpur'));

INSERT INTO foods (id, name, price, icon)
SELECT 'lontong-sayur', 'Lontong Sayur', 3000, 'lontong-sayur'
WHERE NOT EXISTS (SELECT 1 FROM foods WHERE lower(name) = lower('Lontong Sayur'));
