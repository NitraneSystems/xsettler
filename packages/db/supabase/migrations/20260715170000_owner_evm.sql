-- On-chain endpoint owner (merchant wallet EVM address)
ALTER TABLE endpoints
  ADD COLUMN IF NOT EXISTS owner_evm TEXT;
