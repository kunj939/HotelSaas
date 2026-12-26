-- Deletes all menus, orders, invoices and stock on the new platform. Take a backup first.
BEGIN;
DROP TABLE IF EXISTS expenses, stock_movements, recipes, ingredients, feedback, customers, payments, invoices, counters,
  order_events, order_items, orders, checks, qr_codes, restaurant_tables, menu_items, menu_categories;
ALTER TABLE outlets DROP COLUMN address, DROP COLUMN phone, DROP COLUMN gstin, DROP COLUMN tax_bp, DROP COLUMN qr_ordering,
  DROP COLUMN bill_prefix, DROP COLUMN receipt_mm;
DELETE FROM schema_migrations WHERE name = '0002_operations.sql';
COMMIT;
