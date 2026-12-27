-- LOSES: uploaded pictures, chosen designs, unpublished menu drafts, launch steps and the AI cost record.
-- Published dishes, orders and bills stay. Close open practice orders first: without the mark they look like real visits.
ALTER TABLE checks NO FORCE ROW LEVEL SECURITY; -- lets the owner of the table reach every restaurant for this one statement
UPDATE checks SET status='void',closed_at=now() WHERE practice AND status='open';
ALTER TABLE checks FORCE ROW LEVEL SECURITY;
DROP TABLE ai_usage;
DROP TABLE menu_import_files;
DROP TABLE menu_imports;
ALTER TABLE menu_items DROP COLUMN photo_id;
DROP TABLE public_media;
DROP TABLE media;
ALTER TABLE qr_codes DROP COLUMN opened_at;
ALTER TABLE checks DROP COLUMN practice;
ALTER TABLE outlets DROP COLUMN launched_at, DROP COLUMN launch_checks, DROP COLUMN design, DROP COLUMN restaurant_type;
DELETE FROM schema_migrations WHERE name='0008_launchpad.sql';
