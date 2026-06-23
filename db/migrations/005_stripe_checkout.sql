ALTER TABLE orders
ADD COLUMN IF NOT EXISTS stripe_checkout_session_id TEXT;

ALTER TABLE orders
ADD COLUMN IF NOT EXISTS stripe_payment_intent_id TEXT;

ALTER TABLE orders
ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_orders_stripe_checkout_session_id
ON orders(stripe_checkout_session_id);

CREATE INDEX IF NOT EXISTS idx_orders_stripe_payment_intent_id
ON orders(stripe_payment_intent_id);