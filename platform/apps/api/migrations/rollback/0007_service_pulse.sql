-- Loses nothing: these indexes only make reads faster.
DROP INDEX order_events_menu_idx;
DROP INDEX order_events_ref_idx;
DELETE FROM schema_migrations WHERE name='0007_service_pulse.sql';
