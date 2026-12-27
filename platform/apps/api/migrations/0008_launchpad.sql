-- Restaurant Launchpad: menu drafts and their source files, public pictures, design, launch and practice orders.
-- Only adds. Existing rows keep their values and existing pages look the same until a design is chosen.
-- Rollback: migrations/rollback/0008_launchpad.sql
ALTER TABLE outlets
  ADD COLUMN restaurant_type text NOT NULL DEFAULT '',
  -- Null until the restaurant chooses a design: {template, color, layout, logo, hero}.
  ADD COLUMN design jsonb,
  -- When each step was confirmed by hand: {"prices": {"at": …, "by": …}}.
  ADD COLUMN launch_checks jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN launched_at timestamptz;

-- A practice visit goes through guest, kitchen and cashier but never makes an invoice, payment, customer or stock change.
ALTER TABLE checks ADD COLUMN practice boolean NOT NULL DEFAULT false;
-- When a phone last opened this table's menu, to test printed codes.
ALTER TABLE qr_codes ADD COLUMN opened_at timestamptz;

-- Pictures shown to guests. Render's disk is temporary, so they are kept here; uploads are small.
CREATE TABLE media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('logo','hero','dish')),
  mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
  data bytea NOT NULL CHECK (octet_length(data) BETWEEN 1 AND 4194304),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (outlet_id, id)
);
CREATE INDEX media_outlet_idx ON media (outlet_id, kind);
-- Finds the tenant for a public picture, like qr_codes. Holds nothing private, so it has no row-level security.
CREATE TABLE public_media (
  id uuid PRIMARY KEY REFERENCES media(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL
);
ALTER TABLE menu_items ADD COLUMN photo_id uuid;
ALTER TABLE menu_items ADD CONSTRAINT menu_items_photo_fk FOREIGN KEY (outlet_id, photo_id) REFERENCES media(outlet_id, id);
CREATE INDEX menu_items_photo_idx ON menu_items (photo_id) WHERE photo_id IS NOT NULL;

-- A menu being prepared. Nothing in it reaches guests until an owner publishes it.
CREATE TABLE menu_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','published','discarded')),
  rows jsonb NOT NULL DEFAULT '[]',
  published_count integer,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), closed_at timestamptz,
  UNIQUE (outlet_id, id)
);
CREATE UNIQUE INDEX menu_imports_one_open ON menu_imports (outlet_id) WHERE status = 'open';
-- Each uploaded photo, PDF or CSV. Private to the restaurant, and deleted when its draft is published or thrown away.
CREATE TABLE menu_import_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  import_id uuid NOT NULL,
  name text NOT NULL, mime text NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp','application/pdf','text/csv')),
  sha256 text NOT NULL, data bytea NOT NULL CHECK (octet_length(data) BETWEEN 1 AND 4194304),
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','reading','done','failed')),
  attempt integer NOT NULL DEFAULT 0, started_at timestamptz,
  error text, dishes integer, tax_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (outlet_id, id), UNIQUE (import_id, sha256),
  FOREIGN KEY (outlet_id, import_id) REFERENCES menu_imports(outlet_id, id) ON DELETE CASCADE
);

DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['media','menu_imports','menu_import_files'] LOOP
    EXECUTE format('ALTER TABLE %I ADD FOREIGN KEY (organization_id, outlet_id) REFERENCES outlets(organization_id, id)', n);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', n);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', n);
    EXECUTE format('CREATE POLICY %I ON %I USING (organization_id = app_org()) WITH CHECK (organization_id = app_org())', n || '_tenant', n);
  END LOOP;
END $$;

-- What reading menus has cost TableBloom, in millionths of a US dollar. A row is reserved at the highest possible cost
-- before each request and corrected afterwards, so the monthly limit holds. Platform-wide, so it has no row-level security.
CREATE TABLE ai_usage (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  outlet_id uuid NOT NULL, model text NOT NULL,
  input_tokens integer, output_tokens integer,
  cost_micros bigint NOT NULL CHECK (cost_micros >= 0),
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_usage_at_idx ON ai_usage (at);
