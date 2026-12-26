-- Tenancy, identity, plans and demo leads.
-- Rollback: migrations/rollback/0001_foundation.sql
CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE outlets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  -- Public menu address /r/<slug>. Printed QR codes depend on it, so it is globally unique.
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 90),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  city text,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  -- restaurants.id in the PHP/MySQL app, set by the importer.
  legacy_restaurant_id bigint UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  -- Target for composite foreign keys, so a child row cannot point at another tenant's outlet.
  UNIQUE (organization_id, id)
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email = lower(email)),
  full_name text NOT NULL,
  password_hash text NOT NULL,
  is_platform_admin boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  legacy_user_id bigint UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (email)
);

CREATE TABLE memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner','manager','cashier','captain','waiter','chef','inventory_manager','accountant')),
  -- true: every outlet of the organization. false: only those in membership_outlets.
  all_outlets boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id),
  UNIQUE (organization_id, id)
);
CREATE INDEX memberships_user_idx ON memberships (user_id);

CREATE TABLE membership_outlets (
  organization_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  outlet_id uuid NOT NULL,
  PRIMARY KEY (membership_id, outlet_id),
  FOREIGN KEY (organization_id, membership_id) REFERENCES memberships(organization_id, id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, outlet_id) REFERENCES outlets(organization_id, id) ON DELETE CASCADE
);

-- Only a SHA-256 of the cookie value is stored, so a database leak does not leak sign-ins.
CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expiry_idx ON sessions (expires_at);

CREATE TABLE plans (
  code text PRIMARY KEY,
  name text NOT NULL,
  monthly_paise integer NOT NULL CHECK (monthly_paise >= 99900),
  annual_paise integer NOT NULL CHECK (annual_paise >= 99900 * 12)
);
CREATE TABLE plan_features (
  plan_code text NOT NULL REFERENCES plans(code) ON DELETE CASCADE,
  feature text NOT NULL,
  PRIMARY KEY (plan_code, feature)
);

CREATE TABLE subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  outlet_id uuid NOT NULL UNIQUE,
  plan_code text NOT NULL REFERENCES plans(code),
  status text NOT NULL CHECK (status IN ('trial','active','grace','expired','cancelled')),
  -- The price agreed with this customer. Existing customers keep theirs when list prices change.
  agreed_monthly_paise integer NOT NULL CHECK (agreed_monthly_paise >= 0),
  current_period_end date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, outlet_id) REFERENCES outlets(organization_id, id) ON DELETE CASCADE
);
CREATE INDEX subscriptions_org_idx ON subscriptions (organization_id);

CREATE TABLE demo_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_name text NOT NULL,
  owner_name text NOT NULL,
  mobile text NOT NULL CHECK (mobile ~ '^[6-9][0-9]{9}$'),
  city text NOT NULL,
  restaurant_type text NOT NULL,
  outlets integer NOT NULL CHECK (outlets BETWEEN 1 AND 5000),
  preferred_time text NOT NULL,
  consent_version text NOT NULL,
  consented_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','booked','won','lost')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX demo_leads_recent_idx ON demo_leads (created_at DESC, id DESC);
CREATE INDEX demo_leads_mobile_idx ON demo_leads (mobile, created_at DESC);

CREATE TABLE audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_org_idx ON audit_logs (organization_id, created_at DESC);

-- Shared by all API instances. key_hash is an HMAC, never a raw IP address or phone number.
CREATE TABLE rate_events (
  bucket text NOT NULL,
  key_hash bytea NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rate_events_idx ON rate_events (bucket, key_hash, at);
CREATE INDEX rate_events_at_idx ON rate_events (at);

-- Second line of defence behind the API's own checks. With no tenant set these return NULL and match no rows.
CREATE FUNCTION app_org() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.org_id', true), '')::uuid $$;
CREATE FUNCTION app_user() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;

-- FORCE applies the policies to the table owner too, which is how Render's database user connects.
-- Superusers still bypass them, so the API must never connect as one.
ALTER TABLE outlets ENABLE ROW LEVEL SECURITY;
ALTER TABLE outlets FORCE ROW LEVEL SECURITY;
CREATE POLICY outlets_tenant ON outlets USING (organization_id = app_org()) WITH CHECK (organization_id = app_org());

ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
CREATE POLICY memberships_tenant ON memberships USING (organization_id = app_org()) WITH CHECK (organization_id = app_org());
-- A signed-in user may see which organizations they belong to before choosing one.
CREATE POLICY memberships_self ON memberships FOR SELECT USING (user_id = app_user());

ALTER TABLE membership_outlets ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership_outlets FORCE ROW LEVEL SECURITY;
CREATE POLICY membership_outlets_tenant ON membership_outlets USING (organization_id = app_org()) WITH CHECK (organization_id = app_org());

ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions FORCE ROW LEVEL SECURITY;
CREATE POLICY subscriptions_tenant ON subscriptions USING (organization_id = app_org()) WITH CHECK (organization_id = app_org());
