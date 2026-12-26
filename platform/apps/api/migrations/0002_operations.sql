-- Menu, tables, orders, kitchen, billing, stock, customers and expenses. Money is integer paise.
-- Rollback: migrations/rollback/0002_operations.sql
ALTER TABLE outlets
  ADD COLUMN address text,
  ADD COLUMN phone text,
  ADD COLUMN gstin text CHECK (gstin ~ '^[0-9A-Z]{15}$'),
  ADD COLUMN tax_bp integer NOT NULL DEFAULT 500 CHECK (tax_bp BETWEEN 0 AND 2800),
  ADD COLUMN qr_ordering boolean NOT NULL DEFAULT true,
  ADD COLUMN bill_prefix text NOT NULL DEFAULT 'TB' CHECK (bill_prefix ~ '^[A-Z0-9]{1,3}$'),
  ADD COLUMN receipt_mm integer NOT NULL DEFAULT 80 CHECK (receipt_mm IN (58, 80));

CREATE TABLE menu_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  name text NOT NULL,
  position integer NOT NULL DEFAULT 0,
  UNIQUE (outlet_id, name), UNIQUE (outlet_id, id)
);
CREATE TABLE menu_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  category_id uuid NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  food_type text NOT NULL DEFAULT 'veg' CHECK (food_type IN ('veg','nonveg','egg')),
  price_paise integer NOT NULL CHECK (price_paise BETWEEN 0 AND 10000000),
  variants jsonb NOT NULL DEFAULT '[]',
  addons jsonb NOT NULL DEFAULT '[]',
  station text NOT NULL DEFAULT 'Main kitchen',
  available boolean NOT NULL DEFAULT true,
  archived_at timestamptz,
  UNIQUE (outlet_id, id),
  FOREIGN KEY (outlet_id, category_id) REFERENCES menu_categories(outlet_id, id)
);
CREATE INDEX menu_items_outlet_idx ON menu_items (outlet_id) WHERE archived_at IS NULL;

CREATE TABLE restaurant_tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  floor text NOT NULL DEFAULT 'Main floor',
  name text NOT NULL,
  seats integer NOT NULL DEFAULT 4 CHECK (seats BETWEEN 1 AND 100),
  -- What a guest at the table asked for from their phone.
  assist text CHECK (assist IN ('waiter','water','bill')),
  archived_at timestamptz,
  UNIQUE (outlet_id, id)
);
CREATE UNIQUE INDEX tables_name_idx ON restaurant_tables (outlet_id, name) WHERE archived_at IS NULL;

-- Finds the tenant for a scanned code, before any tenant is known. Holds nothing private, so it has no row-level security.
CREATE TABLE qr_codes (
  token text PRIMARY KEY CHECK (length(token) >= 20),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  table_id uuid NOT NULL UNIQUE,
  FOREIGN KEY (outlet_id, table_id) REFERENCES restaurant_tables(outlet_id, id) ON DELETE CASCADE
);

-- One guest visit: a seated table, a takeaway or a delivery. It ends in one invoice.
CREATE TABLE checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  table_id uuid,
  channel text NOT NULL CHECK (channel IN ('dine_in','takeaway','delivery')),
  guest_name text, guest_phone text CHECK (guest_phone ~ '^[6-9][0-9]{9}$'), address text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','void')),
  opened_at timestamptz NOT NULL DEFAULT now(), closed_at timestamptz,
  CHECK ((channel = 'dine_in') = (table_id IS NOT NULL)),
  UNIQUE (outlet_id, id),
  FOREIGN KEY (outlet_id, table_id) REFERENCES restaurant_tables(outlet_id, id)
);
CREATE UNIQUE INDEX checks_one_open_per_table ON checks (table_id) WHERE status = 'open';
CREATE INDEX checks_open_idx ON checks (outlet_id) WHERE status = 'open';

CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  check_id uuid NOT NULL,
  operation_id text NOT NULL,
  kot_no integer NOT NULL,
  source text NOT NULL CHECK (source IN ('staff','qr')),
  -- Guest orders wait as pending until staff accept them.
  status text NOT NULL CHECK (status IN ('pending','accepted','rejected')),
  note text NOT NULL DEFAULT '',
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (outlet_id, operation_id), UNIQUE (outlet_id, id),
  FOREIGN KEY (outlet_id, check_id) REFERENCES checks(outlet_id, id)
);
CREATE INDEX orders_check_idx ON orders (check_id);
CREATE INDEX orders_recent_idx ON orders (outlet_id, created_at DESC);

CREATE TABLE order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  order_id uuid NOT NULL, menu_item_id uuid NOT NULL,
  -- Copied from the menu when ordered, so later menu changes never alter an order.
  name text NOT NULL, variant text NOT NULL DEFAULT '', addons jsonb NOT NULL DEFAULT '[]', station text NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  unit_paise integer NOT NULL CHECK (unit_paise >= 0),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','preparing','ready','served','cancelled')),
  cancel_reason text,
  position integer NOT NULL,
  UNIQUE (outlet_id, id),
  FOREIGN KEY (outlet_id, order_id) REFERENCES orders(outlet_id, id),
  FOREIGN KEY (outlet_id, menu_item_id) REFERENCES menu_items(outlet_id, id)
);
CREATE INDEX order_items_order_idx ON order_items (order_id);

-- Every change to live service adds a row. A screen compares its last id to know whether to refresh.
CREATE TABLE order_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  type text NOT NULL, ref uuid, user_id uuid,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_events_outlet_idx ON order_events (outlet_id, id DESC);

CREATE TABLE counters (
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  key text NOT NULL, value integer NOT NULL,
  PRIMARY KEY (outlet_id, key)
);

-- An issued invoice is never edited. A mistake is cancelled and keeps its number.
CREATE TABLE invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  check_id uuid NOT NULL UNIQUE,
  operation_id text NOT NULL,
  number text NOT NULL,
  business_date date NOT NULL,
  -- Restaurant details and lines exactly as printed.
  snapshot jsonb NOT NULL,
  subtotal_paise integer NOT NULL, discount_paise integer NOT NULL CHECK (discount_paise BETWEEN 0 AND subtotal_paise),
  cgst_paise integer NOT NULL, sgst_paise integer NOT NULL, round_off_paise integer NOT NULL, total_paise integer NOT NULL,
  status text NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','cancelled')),
  cancel_reason text,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (subtotal_paise - discount_paise + cgst_paise + sgst_paise + round_off_paise = total_paise),
  UNIQUE (outlet_id, number), UNIQUE (outlet_id, operation_id), UNIQUE (outlet_id, id),
  FOREIGN KEY (outlet_id, check_id) REFERENCES checks(outlet_id, id)
);
CREATE INDEX invoices_date_idx ON invoices (outlet_id, business_date);
CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  invoice_id uuid NOT NULL,
  mode text NOT NULL CHECK (mode IN ('cash','upi','card')),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (outlet_id, invoice_id) REFERENCES invoices(outlet_id, id)
);
CREATE INDEX payments_invoice_idx ON payments (invoice_id);

CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  phone text NOT NULL CHECK (phone ~ '^[6-9][0-9]{9}$'), name text,
  visits integer NOT NULL DEFAULT 1, spent_paise bigint NOT NULL DEFAULT 0,
  last_visit timestamptz NOT NULL DEFAULT now(),
  UNIQUE (outlet_id, phone)
);
CREATE TABLE feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  order_id uuid NOT NULL UNIQUE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5), comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (outlet_id, order_id) REFERENCES orders(outlet_id, id)
);

CREATE TABLE ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  name text NOT NULL, unit text NOT NULL CHECK (unit IN ('g','ml','pcs')),
  low_level integer NOT NULL DEFAULT 0 CHECK (low_level >= 0),
  UNIQUE (outlet_id, name), UNIQUE (outlet_id, id)
);
CREATE TABLE recipes (
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  menu_item_id uuid NOT NULL, ingredient_id uuid NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (menu_item_id, ingredient_id),
  FOREIGN KEY (outlet_id, menu_item_id) REFERENCES menu_items(outlet_id, id),
  FOREIGN KEY (outlet_id, ingredient_id) REFERENCES ingredients(outlet_id, id)
);
-- Append-only ledger. Current stock is the sum; corrections are new rows.
CREATE TABLE stock_movements (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  ingredient_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('purchase','wastage','count','used')),
  quantity integer NOT NULL,
  order_item_id uuid,
  note text NOT NULL DEFAULT '', user_id uuid,
  at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_item_id, ingredient_id),
  FOREIGN KEY (outlet_id, ingredient_id) REFERENCES ingredients(outlet_id, id),
  FOREIGN KEY (outlet_id, order_item_id) REFERENCES order_items(outlet_id, id)
);
CREATE INDEX stock_ingredient_idx ON stock_movements (ingredient_id);

CREATE TABLE expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  category text NOT NULL, amount_paise integer NOT NULL CHECK (amount_paise > 0), note text NOT NULL DEFAULT '',
  spent_on date NOT NULL, created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX expenses_date_idx ON expenses (outlet_id, spent_on);

DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['menu_categories','menu_items','restaurant_tables','checks','orders','order_items','order_events','counters',
    'invoices','payments','customers','feedback','ingredients','recipes','stock_movements','expenses'] LOOP
    EXECUTE format('ALTER TABLE %I ADD FOREIGN KEY (organization_id, outlet_id) REFERENCES outlets(organization_id, id)', n);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', n);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', n);
    IF n IN ('stock_movements','payments','order_events') THEN
      -- No UPDATE or DELETE policy: these rows cannot be changed once written.
      EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (organization_id = app_org())', n || '_read', n);
      EXECUTE format('CREATE POLICY %I ON %I FOR INSERT WITH CHECK (organization_id = app_org())', n || '_add', n);
    ELSE
      EXECUTE format('CREATE POLICY %I ON %I USING (organization_id = app_org()) WITH CHECK (organization_id = app_org())', n || '_tenant', n);
    END IF;
  END LOOP;
END $$;
