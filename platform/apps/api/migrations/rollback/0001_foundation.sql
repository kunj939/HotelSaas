-- Deletes every table of the new platform and all data in them. Take a backup first.
-- Never touches the PHP app, which uses a separate MySQL database.
BEGIN;
DROP TABLE IF EXISTS rate_events, audit_logs, demo_leads, subscriptions, plan_features, plans, sessions,
  membership_outlets, memberships, users, outlets, organizations;
DROP FUNCTION IF EXISTS app_org(), app_user();
DELETE FROM schema_migrations WHERE name = '0001_foundation.sql';
COMMIT;
