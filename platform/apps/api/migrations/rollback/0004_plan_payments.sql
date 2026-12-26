-- Deletes the record of every plan payment. Take a backup first.
DROP TABLE plan_payments;
DROP TABLE platform_settings;
DELETE FROM schema_migrations WHERE name='0004_plan_payments.sql';
