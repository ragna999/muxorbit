import { createHmac, timingSafeEqual } from "node:crypto"
import { Asset } from "@stellar/stellar-sdk"
import { server, checkNetwork, readPayments, TESTNET } from "@muxorbit/sdk"
import { VAULT } from "../../../packages/sdk/src/demo.ts"
import archive from "../../../docs/testnet.json" with { type: "json" }
import type { Store } from "./store.ts"

export function signature(key: string, timestamp: string, body: string) {
  return createHmac("sha256", key)
    .update(timestamp + "." + body)
    .digest("hex")
}
export function receive(
  store: Store,
  key: string,
  timestamp: string,
  sig: string,
  body: string,
  now = Date.now(),
) {
  if (
    !/^\d{13}$/.test(timestamp) ||
    Math.abs(now - Number(timestamp)) > 300000 ||
    !/^([0-9a-f]{64})$/.test(sig) ||
    !timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(signature(key, timestamp, body), "hex"))
  )
    throw new Error("Invalid signature or timestamp")
  return store.activate(JSON.parse(body).id, body)
}

export async function deliver(store: Store, key: string, url: string) {
  for (const job of store.due()) {
    const timestamp = Date.now().toString()
    const sig = signature(key, timestamp, job.body)
    let ok = false
    try {
      const response = await fetch(url, {
        method: "POST",
        body: job.body,
        redirect: "error",
        signal: AbortSignal.timeout(4000),
        headers: {
          "Content-Type": "application/json",
          "X-Orbit-Time": timestamp,
          "X-Orbit-Signature": sig,
        },
      })
      ok = response.ok
      await response.body?.cancel()
    } catch {
      /* A failed delivery stays in the outbox for a bounded retry. */
    }
    store.finish(job, ok)
  }
}

export function assertRetention(ledger: number, oldest: number, latest: number) {
  if (ledger < oldest || ledger > latest)
    throw new Error("Ledger history gap. Restore a trusted checkpoint before resuming.")
}

export class Indexer {
  client = server()
  sync = "Connecting"
  lastSync: number | null = null
  balance: string | null = null
  constructor(private store: Store) {}
  async poll() {
    try {
      await checkNetwork(this.client)
      const health = await this.client.getHealth()
      const pos = this.store.position()
      if (!pos) throw new Error("Missing ledger checkpoint")
      // A new clone can outlive the RPC retention window. Keep the recorded
      // receipts and flag the gap permanently. Never discard a saved cursor.
      if (!pos.cursor && pos.ledger === archive.latest && pos.ledger < health.oldestLedger) {
        this.store.markGap(pos.ledger + 1, health.oldestLedger - 1)
        pos.ledger = health.oldestLedger
      }
      assertRetention(pos.ledger, health.oldestLedger, health.latestLedger)
      const page = await readPayments(
        this.client,
        VAULT,
        pos.cursor ? { cursor: pos.cursor } : { startLedger: pos.ledger },
      )
      const watermark = page.full ? (page.payments.at(-1)?.ledger ?? pos.ledger) : page.latest
      if (page.full && !page.cursor) throw new Error("Missing pagination cursor")
      this.store.ingest(page.payments, page.cursor || null, watermark)
      this.sync = "Catching up"
      if (!page.full) {
        const data = await this.client.getSACBalance(VAULT, Asset.native(), TESTNET)
        this.balance = data.balanceEntry?.amount ?? "0"
        this.lastSync = Date.now()
        this.sync = this.store.hasGap() ? "History gap" : "Live"
      }
      return page.full ? 100 : 5000
    } catch (e) {
      this.sync =
        e instanceof Error && e.message.includes("Ledger history gap") ? "History gap" : "Offline"
      console.warn("Indexer:", e instanceof Error ? e.message : "RPC unavailable")
      return 15000
    }
  }
}
