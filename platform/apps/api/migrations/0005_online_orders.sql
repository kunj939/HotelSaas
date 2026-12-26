-- The link guests use to order for pickup or delivery. Only adds a table. Rollback: migrations/rollback/0005_online_orders.sql
-- Finds the tenant for a public address, like public_sites. A row exists only while online orders are on, so it needs no row-level security.
CREATE TABLE order_links (
  slug text PRIMARY KEY,
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL UNIQUE,
  delivery boolean NOT NULL DEFAULT false,
  FOREIGN KEY (organization_id, outlet_id) REFERENCES outlets(organization_id, id) ON DELETE CASCADE
);
