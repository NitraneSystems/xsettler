# @x500/shared

Hedera-only chain adapter leaf.

- **Live:** `getNativeHbarBalance`, `checkAgentEligibility` (weak V1: balance ≥ premium; prepaid escrow is operator-side)
- **On-chain:** `readEndpointConfigs`, `getEndpoint`, `submitSettleBatch` when
  `config/deployments.testnet.json` exists; otherwise `Phase2RequiredError` (never silent empty success).

Premium settle path uses prepaid escrow on `X500Pool` (not agent CryptoAllowance/HAS).
Contract execute primitives use `@hiero-ledger/sdk@2.85.0` (same version as `@x402/hedera`).
