-- Suppliers, purchase costs, loyalty points, restaurant websites and bills made without internet. Money is integer paise.
-- Rollback: migrations/rollback/0003_growth.sql
ALTER TABLE outlets
  ADD COLUMN about text NOT NULL DEFAULT '',
  ADD COLUMN opening_hours text NOT NULL DEFAULT '',
  -- Share of each bill returned as points, in basis points. 0 turns loyalty off. One point is worth one rupee.
  ADD COLUMN loyalty_bp integer NOT NULL DEFAULT 0 CHECK (loyalty_bp BETWEEN 0 AND 2000);

-- The number printed on a bill made offline, before the server gave it a final number.
ALTER TABLE invoices ADD COLUMN offline_ref text;

-- Finds the tenant for a public website address. A row exists only while the site is published, so it needs no row-level security.
CREATE TABLE public_sites (
  slug text PRIMARY KEY,
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL UNIQUE,
  FOREIGN KEY (organization_id, outlet_id) REFERENCES outlets(organization_id, id) ON DELETE CASCADE
);

CREATE TABLE suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  name text NOT NULL, phone text NOT NULL DEFAULT '',
  UNIQUE (outlet_id, name), UNIQUE (outlet_id, id)
);
CREATE TABLE purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  supplier_id uuid NOT NULL,
  operation_id text NOT NULL,
  bill_no text NOT NULL DEFAULT '', bought_on date NOT NULL,
  total_paise integer NOT NULL CHECK (total_paise > 0),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (outlet_id, operation_id), UNIQUE (outlet_id, id),
  FOREIGN KEY (outlet_id, supplier_id) REFERENCES suppliers(outlet_id, id)
);
CREATE INDEX purchases_supplier_idx ON purchases (supplier_id);
CREATE TABLE supplier_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  supplier_id uuid NOT NULL,
  operation_id text NOT NULL,
  amount_paise integer NOT NULL CHECK (amount_paise > 0), paid_on date NOT NULL,
  user_id uuid, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (outlet_id, operation_id),
  FOREIGN KEY (outlet_id, supplier_id) REFERENCES suppliers(outlet_id, id)
);
CREATE INDEX supplier_payments_supplier_idx ON supplier_payments (supplier_id);
ALTER TABLE stock_movements
  ADD COLUMN purchase_id uuid,
  ADD COLUMN cost_paise integer CHECK (cost_paise >= 0),
  ADD FOREIGN KEY (outlet_id, purchase_id) REFERENCES purchases(outlet_id, id);

ALTER TABLE customers ADD UNIQUE (outlet_id, id);
-- Append-only. A customer's balance is the sum; a cancelled bill adds a reversing row.
CREATE TABLE loyalty_transactions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL, outlet_id uuid NOT NULL,
  customer_id uuid NOT NULL, invoice_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('earned','used','reversed')),
  points integer NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (invoice_id, kind),
  FOREIGN KEY (outlet_id, customer_id) REFERENCES customers(outlet_id, id),
  FOREIGN KEY (outlet_id, invoice_id) REFERENCES invoices(outlet_id, id)
);
CREATE INDEX loyalty_customer_idx ON loyalty_transactions (customer_id);

DO $$ DECLARE n text; BEGIN
  FOREACH n IN ARRAY ARRAY['suppliers','purchases','supplier_payments','loyalty_transactions'] LOOP
    EXECUTE format('ALTER TABLE %I ADD FOREIGN KEY (organization_id, outlet_id) REFERENCES outlets(organization_id, id)', n);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', n);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', n);
    IF n = 'suppliers' THEN
      EXECUTE format('CREATE POLICY %I ON %I USING (organization_id = app_org()) WITH CHECK (organization_id = app_org())', n || '_tenant', n);
    ELSE
      EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (organization_id = app_org())', n || '_read', n);
      EXECUTE format('CREATE POLICY %I ON %I FOR INSERT WITH CHECK (organization_id = app_org())', n || '_add', n);
    END IF;
  END LOOP;
END $$;
