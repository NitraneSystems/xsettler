# x500 Settler 

Worker that leases `settle_ jobs`, runs on-chain `settleBatch`, and pushes the indexer.

## Setup

```bash
pnpm install
cp .env.example .env
pnpm build
pnpm start
```

Default port: `8789` (`SETTLER_PORT`). Health only — work is poll-based.
