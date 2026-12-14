# MuxOrbit

**Which order should the store unlock when two buyers owe the same amount?** MuxOrbit routes each invoice to a different Stellar `W…` address on one Soroban vault. The buyer can pay in installments without typing a memo. A sample store shows how to fulfill the order once even when notifications are retried.

[Open the live demo](https://muxorbit.vercel.app/) · [Inspect the vault](https://lab.stellar.org/r/testnet/contract/CCPE5HNNO7KRB6ACEUU5FXNHEWB5DXESSIDMEWB6KKDMOQLP5C3UE2BG) · [Review recorded Testnet events](docs/testnet.json)

![MuxOrbit dashboard showing invoice progress and a shared vault](docs/overview.png)

## Try it in two minutes

1. Open **Invoices**. Compare Studio license and Team workspace. Both requested 50 XLM. Team workspace settled first. Studio license received 20, then 30. Expand the receipts to check each transaction.
2. Create a **new** invoice for 2 XLM. Copy its checkout link and open it in another browser. On Vercel the link carries the request, including its label. Use public demo data only.
3. Choose **Connect wallet → Try a Testnet wallet**. Friendbot funds an ephemeral account. Its key lives in the tab until refresh or disconnect. Alternatively use a Freighter-compatible extension on Stellar Testnet.
4. Pay 1 XLM. Wait for **Partial** and pay the remaining 1 XLM. Check the merchant tab for **Paid**. Under **Developers**, decode both W addresses and compare their shared contract and distinct 64-bit IDs.
5. In the local app, open **Developers → Store fulfillment → Replay**. Delivery attempts increase. The activation count stays at one.

**Testnet only.** The public demonstration shares a single developer-controlled vault across visitors. Do not send real assets. Only its configured owner can withdraw. No user should share a secret key.

## How to run

Use Node.js 22.13 or newer with built-in SQLite and pnpm 12.29.0. Tested on Node.js 26.10.0. The app has no required environment variables, wallet credentials, Rust toolchain or database service.

```sh
git clone https://github.com/ragna999/muxorbit.git
cd muxorbit
pnpm install --frozen-lockfile --ignore-scripts
pnpm dev
```

Open [127.0.0.1:4173](http://127.0.0.1:4173). The startup command builds the UI and runs the API, event worker and example store on loopback. Optional `PORT` changes the port and `MUXORBIT_DATA` selects another data directory. The default is `.local/`. Keep the process running to ingest payments while the tab is closed.

| Capability | Vercel | Local app |
| --- | --- | --- |
| Create requests and sign Testnet payments | Browser storage and shareable links | SQLite and links on this computer |
| Receive SAC events | Browser polls RPC while open | Node worker with durable cursor |
| Recover historical activity | Captured demo receipts plus retained RPC history | Captured demo receipts plus persisted database |
| Signed webhook and order activation | Run the local example | HTTP delivery to the bundled shop |
| Treasury withdrawal | Only the deployed owner may sign | Same on-chain restriction |

Invoice labels and IDs belong to the creating workspace. A different workspace can see deposits to the shared vault as **Needs review**. Hosted link fields are unsigned and editable. Verify the amount and recipient before paying. Hosted links do not authorize fulfillment. A production store would serve authenticated requests from its own database.

## Testnet evidence

Stellar Protocol 30 · native XLM · amounts stored in stroops.

| Reference | Value |
| --- | --- |
| Vault | `CCPE5HNNO7KRB6ACEUU5FXNHEWB5DXESSIDMEWB6KKDMOQLP5C3UE2BG` |
| Native asset contract | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| Owner and fixed treasury | `GABLNC3DEU6FS7QFMJCDFEYYORFOYDL4BEHQVH3BEOCXBGWPQ7J4SNFO` |
| Deployed WASM SHA-256 | `a46092b12a54203cfd94b39704242d0ac4f528a0e642e80aa183b9c5d085ec40` |

| Ledger | Operation | Result |
| ---: | --- | --- |
| 6249277 | [Deploy vault](https://stellar.expert/explorer/testnet/tx/02d5cb89a61202599386bd7f31d751fb2d08c515949ec0acbd500375ade9bc67) | Owner, treasury and asset fixed at construction |
| 6249289 | [Deposit 1 XLM](https://stellar.expert/explorer/testnet/tx/2b55e6ff69692b55e25c3a59fbbc34ac3783738db115ad02c8ba664d5b84bd3a) | ID 1042, vault balance increased from zero to one |
| 6249299 | [Withdraw 1 XLM](https://stellar.expert/explorer/testnet/tx/3d78ec78865f30255f8515ae8d04b1985ea9b4417e577662bf8307d625e0b932) | Vault balance returned to zero |
| 6249322 | [Pay 50 XLM](https://stellar.expert/explorer/testnet/tx/ca95edf31c55b0af5c018b9a558142b8b2a807941a3f592265797d7fa0d75b26) | ID 1044 paid |
| 6249323 | [Pay 20 XLM](https://stellar.expert/explorer/testnet/tx/098df4e2e664ce54204ce8f5b65ad13b9ec551575a7ba55d34fb6fe0155ce718) | ID 1043 partial |
| 6249324 | [Pay 30 XLM](https://stellar.expert/explorer/testnet/tx/1af0a16878c5aa63d6abb7324b7b8625eda8b9a66dedbffbf3f548e7ec0fd11c) | ID 1043 paid |
| 6249325 | [Pay 5 XLM](https://stellar.expert/explorer/testnet/tx/9bde25b9ce9838f0b2ed4443558ba488b008a663f3a3395d7c5593c75585d9c0) | ID 1045 partial |
| 6249487 | [Pay 1 XLM from Vercel](https://stellar.expert/explorer/testnet/tx/b6bac3e0a35b269a414cdfa8d3cc3997acc94eca635c43c2bf821e22513f9e89) | [Separate browser checkout](docs/browser-checkout.json) observed by the buyer and merchant |

`pnpm verify` matches the deployment and seven transaction receipts against the public RPC while they remain available. Exit code 2 means the deployment has aged out of this RPC or Testnet reset. The recorded receipts are a point-in-time export. New activity can change the balance and invoice status. Testnet history and contract state can expire.

## How it works

The [SDK](packages/sdk/src/index.ts) wraps Stellar JS SDK 17.4.0. A W address encodes one contract and one unsigned 64-bit routing ID, as specified in [CAP-84](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md). The same base contract is visible in every address. There is one on-chain balance, no privacy guarantee and no independent withdrawal authority per ID.

```ts
import { deriveWAddress, parseWAddress, readPayments, server } from "@muxorbit/sdk"

const vault = "CCPE5HNNO7KRB6ACEUU5FXNHEWB5DXESSIDMEWB6KKDMOQLP5C3UE2BG"
const address = deriveWAddress(vault, "1042")
const { muxedId } = parseWAddress(address)
const rpc = server()
const { latestLedger } = await rpc.getHealth()
const { payments, cursor } = await readPayments(rpc, vault, { startLedger: latestLedger })
```

- Use `pnpm orbit address 1042` or `pnpm orbit decode <W_ADDRESS>` from this workspace. For a new invoice, `pnpm orbit pay <W_ADDRESS> 1` sends 1 Testnet XLM with a throwaway Friendbot account. Check transaction status before retrying.
- A direct transfer calls the native Stellar Asset Contract. The receipt contains the base destination and `to_muxed_id`. The recipient vault has no callback. The worker validates the network, emitting contract, recipient, amount and event ID.
- The [SQLite store](apps/api/src/store.ts) records event IDs, credited totals, notification jobs and cursor in one transaction. Multiple events can share a transaction hash. Late or unidentified payments require review. The first crossing of the invoice total queues one notification. Overpayments are flagged, with no automatic refunds.
- The [sample receiver](apps/api/src/worker.ts) checks an HMAC-SHA256 of the timestamp and raw payload with a five-minute tolerance. Delivery retries up to five attempts. A unique order key prevents duplicate activation even after a crash. This is a loopback example with a per-process secret.
- The [Rust contract](contracts/mux_vault/src/lib.rs) enforces owner authorization and amount bounds. Withdrawal never takes a caller-provided destination. Treasury policy, invoice matching and order activation are separate responsibilities.

## Verification and limits

```sh
pnpm check
pnpm test
pnpm build
pnpm test:browser
pnpm build:hosted
```

The browser test needs Google Chrome. It uses a fresh temporary database. `pnpm build:hosted` produces the static Vercel site in `apps/web/dist-hosted/`. Local and hosted demos initially replay six documented Testnet events against sample order labels. Only the local version dispatches these to its example store. An unavailable RPC or retention gap is indicated in the UI. A persisted cursor outside retention requires recovery from trusted history. No external merchant API, mainnet support, token swaps, automatic splits or production security audit is included.

For contract development use Stellar CLI 30.0.1, Rust with the `wasm32v1-none` target and the locked Soroban SDK 30.0.0. The web demo uses the existing vault.

```sh
rustup target add wasm32v1-none
cargo test --locked
cargo clippy --locked --all-targets -- -D warnings
stellar contract build --locked --optimize=false
```

If Apple’s linker reports an unsupported architecture in a newer macOS SDK, select an installed compatible SDK for the current shell. On the development machine that was `export SDKROOT=/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk`.

## License

[MIT](LICENSE) © 2026 MuxOrbit contributors. Inter and Manrope retain their SIL Open Font Licenses in [public](apps/web/public). Each web build includes third-party notices.
