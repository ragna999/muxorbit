import { test, expect, vi, afterEach } from "vitest"
import { Address, Contract, nativeToScVal, rpc } from "@stellar/stellar-sdk"
import {
  deriveWAddress,
  parseWAddress,
  parseTransfer,
  formatXLM,
  stroops,
  XLM,
  type Payment,
} from "@muxorbit/sdk"
import { VAULT, OWNER } from "../packages/sdk/src/demo.ts"
import { Store } from "../apps/api/src/store.ts"
import { receive, signature, deliver, assertRetention } from "../apps/api/src/worker.ts"
import evidence from "../docs/testnet.json" with { type: "json" }
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const receipt: Payment = {
  ...evidence.events[0],
  direction: "in",
  mux: "0",
  amount: "50",
  time: 101,
}
const db = () => {
  const s = new Store()
  s.add({ id: "0", ref: "A", created: 100, expires: 120, amount: "100", label: "A" })
  return s
}
const events = evidence.events as Payment[]
afterEach(() => vi.unstubAllGlobals())
test.each(["0", "1042", "9007199254740993", "18446744073709551615"])("lossless route %s", (id) => {
  const w = deriveWAddress(VAULT, id)
  expect(parseWAddress(w)).toEqual({ contractId: VAULT, muxedId: BigInt(id) })
  if (id === "1042") expect(w).toBe(evidence.w)
})
test("invalid addresses, ranges and decimal precision", () => {
  for (const bad of ["-1", "01", "1e4", "18446744073709551616"])
    expect(() => deriveWAddress(VAULT, bad)).toThrow()
  for (const bad of ["0", "-1", "1.00000001", "Infinity", "01", "1e2"])
    expect(() => stroops(bad)).toThrow()
  expect(() => parseWAddress(VAULT)).toThrow()
  expect(formatXLM(stroops("9007199254740993.0000001"))).toBe("9007199254740993.0000001")
})
test("decodes real SAC-shaped XDR including zero and rejects impostors", () => {
  const e: rpc.Api.EventResponse = {
    id: "event",
    type: "contract",
    ledger: 2,
    transactionIndex: 1,
    operationIndex: 1,
    ledgerClosedAt: "2026-12-14T18:00:00Z",
    txHash: evidence.events[0].hash,
    contractId: new Contract(XLM),
    topic: [
      nativeToScVal("transfer", { type: "symbol" }),
      new Address(OWNER).toScVal(),
      new Address(VAULT).toScVal(),
      nativeToScVal("native"),
    ],
    value: nativeToScVal(
      { amount: 5n, to_muxed_id: 0n },
      { type: { amount: ["symbol", "i128"], to_muxed_id: ["symbol", "u64"] } },
    ),
  }
  expect(parseTransfer(e, VAULT)).toMatchObject({ mux: "0", amount: "5" })
  expect(parseTransfer({ ...e, contractId: new Contract(VAULT) }, VAULT)).toBeNull()
  expect(parseTransfer({ ...e, inSuccessfulContractCall: false }, VAULT)).toBeNull()
  expect(parseTransfer(e, XLM)).toBeNull()
  expect(parseTransfer({ ...e, value: nativeToScVal(1n, { type: "i128" }) }, VAULT)?.mux).toBeNull()
})
test("replays the archived six Testnet events without duplicate credit", () => {
  const s = new Store(":memory:", true)
  s.ingest(events.slice(0, 3), "p1", 1)
  expect(s.route("1043")?.received).toBe("0")
  expect(s.route("1044")?.received).toBe("500000000")
  s.ingest(events.slice(0, 4), "p2", 2)
  expect(s.route("1043")?.received).toBe("200000000")
  s.ingest(events, "p3", 3)
  expect(s.view().items.map((i) => i.status)).toEqual([
    "Pending",
    "Partial",
    "Paid",
    "Paid",
    "Active",
  ])
  expect(s.view().payments).toHaveLength(6)
  expect(s.due()).toHaveLength(2)
})
test("same hash with two different event IDs can settle once", () => {
  const s = db()
  s.ingest([receipt, receipt, { ...receipt, id: "two" }, { ...receipt, id: "three" }], null, 1)
  expect(s.view().items[0]).toMatchObject({ received: "150", status: "Overpaid" })
  expect(s.due()).toHaveLength(1)
})
test("late, missing ID and unknown ID payments go to review", () => {
  const s = db()
  s.ingest(
    [
      receipt,
      { ...receipt, id: "late", time: 120 },
      { ...receipt, id: "bare", mux: null },
      { ...receipt, id: "unknown", mux: "9" },
    ],
    null,
    1,
  )
  expect(s.view(130).items[0].status).toBe("Expired")
  expect(s.view().payments.filter((p) => p.result === "review")).toHaveLength(3)
  s.ingest([{ ...receipt, id: "delayed", time: 119 }], null, 1)
  expect(s.view(130).items[0].status).toBe("Paid")
})
test("rollback prevents a partial checkpoint, reopening recovers it", () => {
  const path = join(mkdtempSync(join(tmpdir(), "orbit-")), "test.sqlite")
  const a = new Store(path, true)
  a.ingest(events.slice(0, 2), "first", 1)
  expect(() => a.ingest([events[2], { ...receipt, amount: "invalid" }], "bad", 2)).toThrow()
  a.db.close()
  const b = new Store(path)
  expect(b.position()?.cursor).toBe("first")
  expect(b.route("1044")?.received).toBe("0")
  b.ingest(events, "restored", 3)
  expect(b.route("1044")?.received).toBe("500000000")
  b.db.close()
  expect(() => assertRetention(5, 6, 8)).toThrow()
  expect(() => assertRetention(9, 6, 8)).toThrow()
})
test("HTTP retry, duplicate delivery and invalid signature", async () => {
  const s = db()
  s.ingest([{ ...receipt, amount: "100" }], null, 1)
  const body = s.due()[0].body
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")))
  await deliver(s, "key", "http://127.0.0.1/")
  expect(s.due()).toHaveLength(0)
  expect(s.due(Date.now() + 5000)[0].attempts).toBe(1)
  const ts = String(Date.now()),
    sig = signature("key", ts, body)
  expect(() => receive(s, "key", ts, sig, body + "x")).toThrow()
  expect(() => receive(s, "key", ts, sig, body, Date.now() + 400000)).toThrow()
  expect(receive(s, "key", ts, sig, body)).toBe(true)
  expect(receive(s, "key", ts, sig, body)).toBe(false)
  expect(s.view().items[0].active).toBe(true)
})
