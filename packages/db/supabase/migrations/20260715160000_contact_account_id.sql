-- Merchant Hedera account for x402 payTo (set at dashboard registration).
ALTER TABLE endpoints
  ADD COLUMN IF NOT EXISTS contact_account_id TEXT;
