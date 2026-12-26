-- Deletes suppliers, purchase bills, loyalty points and website text. Orders, bills and stock quantities stay. Take a backup first.
BEGIN;
DROP TABLE IF EXISTS loyalty_transactions, supplier_payments, public_sites;
ALTER TABLE stock_movements DROP COLUMN purchase_id, DROP COLUMN cost_paise;
DROP TABLE IF EXISTS purchases, suppliers;
ALTER TABLE customers DROP CONSTRAINT customers_outlet_id_id_key;
ALTER TABLE invoices DROP COLUMN offline_ref;
ALTER TABLE outlets DROP COLUMN about, DROP COLUMN opening_hours, DROP COLUMN loyalty_bp;
DELETE FROM schema_migrations WHERE name = '0003_growth.sql';
COMMIT;
