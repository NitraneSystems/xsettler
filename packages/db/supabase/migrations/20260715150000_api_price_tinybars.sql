-- Merchant API meter price (x402 / paid routes), separate from insurance premium.
ALTER TABLE endpoints
  ADD COLUMN IF NOT EXISTS api_price_tinybars BIGINT NOT NULL DEFAULT 1000000;
