-- Service Pulse reads how long each order, table and dish has been waiting from order_events. Only adds indexes; no data changes.
-- Rollback: migrations/rollback/0007_service_pulse.sql
CREATE INDEX order_events_ref_idx ON order_events (outlet_id, ref);
CREATE INDEX order_events_menu_idx ON order_events (outlet_id, id DESC) WHERE type LIKE 'menu.%';
