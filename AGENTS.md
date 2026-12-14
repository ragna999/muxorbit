# MuxOrbit development

Read README.md for setup, public evidence and the two runtime modes. Always work on Stellar Testnet. Do not commit keys, local SQLite files, Vercel metadata, test profiles or wallet configuration.

- Rust policy lives in contracts/mux_vault. The SAC owns balances and emits the routing ID.
- The TypeScript workspace package in packages/sdk owns StrKeys, parsing, amount conversion and transaction builders.
- apps/api runs one loopback worker and a reference webhook receiver. apps/web has local API and hosted browser modes.
- Run pnpm check, pnpm test, pnpm build and pnpm build:hosted after TypeScript changes. Use pnpm test:browser with Chrome after building locally.
- For Rust changes run cargo fmt --check, cargo test --locked and stellar contract build --locked --optimize=false.
- pnpm verify is a read-only network check. tests/checkout-live.ts and the pay command broadcast actual Testnet transactions. Keep them separate from unit tests.
- Keep the recorded receipts intact unless replacing them with a newly verified capture. Do not treat archive replay as a fresh transfer.
