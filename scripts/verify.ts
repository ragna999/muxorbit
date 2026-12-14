import assert from "node:assert/strict"
import {
  server,
  checkNetwork,
  readPayments,
  TESTNET,
  XLM,
  deriveWAddress,
  parseWAddress,
  type Payment,
} from "@muxorbit/sdk"
import { VAULT, DEPLOY, FIRST_TRANSFER } from "../packages/sdk/src/demo.ts"
import { Asset } from "@stellar/stellar-sdk"
import archive from "../docs/testnet.json" with { type: "json" }
import browser from "../docs/browser-checkout.json" with { type: "json" }

const expected = [...archive.events, browser.event]
assert.equal(archive.vault, VAULT)
assert.equal(archive.deployment, DEPLOY)
assert.equal(archive.token, XLM)
assert.equal(archive.events[0].hash, FIRST_TRANSFER)
assert.equal(deriveWAddress(VAULT, "1042"), archive.w)
assert.equal(parseWAddress(archive.w).contractId, VAULT)
assert.equal(browser.event.mux, browser.invoice.id)
assert.equal(browser.event.amount, browser.invoice.amount)
assert.equal(new Set(expected.map((e) => e.id)).size, expected.length)
assert.equal(
  archive.events
    .reduce((sum, p) => sum + (p.direction === "in" ? 1n : -1n) * BigInt(p.amount), 0n)
    .toString(),
  archive.balance,
)
console.log("Archive consistent. Checking Stellar Testnet RPC…")

const client = server()
await checkNetwork(client)
const health = await client.getHealth()
if (health.oldestLedger > archive.start || health.latestLedger < archive.start) {
  console.warn(
    "Deployment outside this RPC window. Live verification unavailable. Check the explorer links in the README.",
  )
  process.exitCode = 2
} else {
  const deploy = await client.getTransaction(DEPLOY)
  assert.equal(deploy.status, "SUCCESS")
  assert.equal(deploy.ledger, archive.start)
  const receipts = new Map<string, Payment>()
  let position: { startLedger: number } | { cursor: string } = { startLedger: deploy.ledger }
  for (let i = 0; i < 100; i++) {
    const page = await readPayments(client, VAULT, position)
    for (const event of page.payments) receipts.set(event.id, event)
    if (expected.every((e) => receipts.has(e.id)) || !page.cursor || !page.full) break
    position = { cursor: page.cursor }
  }
  for (const sample of expected) {
    const actual = receipts.get(sample.id)
    assert.deepEqual(actual, sample)
    const tx = await client.getTransaction(sample.hash)
    assert.equal(tx.status, "SUCCESS")
    assert.equal(tx.ledger, sample.ledger)
    console.log("Verified", sample.hash, "at ledger", sample.ledger)
  }
  const balance = await client.getSACBalance(VAULT, Asset.native(), TESTNET)
  console.log(
    "Verified deployment and 7 transfers. Current vault balance in stroops:",
    balance.balanceEntry?.amount ?? "0",
  )
}
