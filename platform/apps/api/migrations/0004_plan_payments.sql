-- Plan payments: through PayU, or by UPI with a reference the team checks in its bank account.
-- Only adds tables. Rollback: migrations/rollback/0004_plan_payments.sql
CREATE TABLE platform_settings (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Read only by TableBloom's team, like demo_leads, so there is no tenant policy.
CREATE TABLE plan_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_name text NOT NULL,
  owner_name text NOT NULL,
  mobile text NOT NULL CHECK (mobile ~ '^[6-9][0-9]{9}$'),
  email text NOT NULL,
  city text NOT NULL,
  plan_code text NOT NULL REFERENCES plans(code),
  months integer NOT NULL CHECK (months IN (1, 12)),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  method text NOT NULL CHECK (method IN ('payu','upi')),
  -- UPI: the bank reference the buyer typed. PayU: our own transaction ID.
  reference text NOT NULL,
  payu_id text,
  -- Made with PayU's test keys, so no money was received.
  test boolean NOT NULL DEFAULT false,
  -- started: sent to PayU, result unknown. paid: PayU confirmed it. pending: UPI reference to check by hand.
  status text NOT NULL CHECK (status IN ('started','failed','paid','pending','approved','rejected')),
  -- The restaurant this payment was used for.
  organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- One payment counts once. A rejected reference may be sent again, for example after a typing mistake.
CREATE UNIQUE INDEX plan_payments_reference_idx ON plan_payments (reference) WHERE status <> 'rejected';
CREATE INDEX plan_payments_recent_idx ON plan_payments (created_at DESC, id DESC);
