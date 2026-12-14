import { Asset } from "@stellar/stellar-sdk"
import {
  server,
  checkNetwork,
  TESTNET,
  readPayments,
  stroops,
  deriveWAddress,
  type Payment,
} from "@muxorbit/sdk"
import { VAULT } from "../../../packages/sdk/src/demo.ts"
import {
  asInvoice,
  classify,
  demoRequests,
  type View,
  type Route,
  type Invoice,
} from "../../api/src/records.ts"
import proof from "../../../docs/testnet.json"

export const hosted = import.meta.env.MODE === "hosted"
const storage = "muxorbit-" + VAULT
const client = server()
const known = new Map<string, Payment>((proof.events as Payment[]).map((p) => [p.id, p]))
let balance = proof.balance,
  ledger = proof.latest,
  cursor = "",
  lastSync: number | null = null
let next = 0,
  sync = "Connecting",
  gap = false
const saved = (): Route[] => JSON.parse(localStorage.getItem(storage) ?? "[]")
export const link = (i: Invoice) => {
  const path = location.origin + location.pathname + "#/pay/" + i.id
  if (!hosted || demoRequests.some((r) => r.id === i.id)) return path
  const { id, ref, label, created, amount, expires } = i
  return (
    path +
    "?request=" +
    encodeURIComponent(JSON.stringify({ id, ref, label, created, amount, expires }))
  )
}
function shared(): Route | undefined {
  try {
    const [base, param] = location.hash.split("?")
    const r = JSON.parse(new URLSearchParams(param).get("request") ?? "null")
    if (
      !r ||
      base !== "#/pay/" + r.id ||
      typeof r.id !== "string" ||
      typeof r.label !== "string" ||
      r.label.length > 64 ||
      typeof r.ref !== "string" ||
      !/^INV-\d{1,20}$|^DEP-\d{1,20}$/.test(r.ref) ||
      !Number.isSafeInteger(r.created) ||
      (r.expires !== null && (!Number.isSafeInteger(r.expires) || r.expires <= r.created)) ||
      (r.amount !== null &&
        (typeof r.amount !== "string" ||
          !/^[1-9]\d{0,38}$/.test(r.amount) ||
          BigInt(r.amount) >= 2n ** 127n))
    )
      return
    deriveWAddress(VAULT, r.id)
    return {
      id: r.id,
      ref: r.ref,
      label: r.label,
      created: r.created,
      amount: r.amount,
      expires: r.expires,
    }
  } catch {
    return
  }
}

export function snapshot(): View {
  const routes = [...demoRequests, ...(hosted ? saved() : [])]
  const extra = hosted ? shared() : undefined
  if (extra && !routes.some((r) => r.id === extra.id)) routes.push(extra)
  const totals = new Map<string, bigint>()
  const payments = [...known.values()].reverse().map((p) => {
    const r = routes.find((row) => row.id === p.mux)
    const result = classify(r, p)
    if (r && (result === "credited" || result === "account"))
      totals.set(r.id, (totals.get(r.id) ?? 0n) + BigInt(p.amount))
    return { ...p, result }
  })
  return {
    items: routes.reverse().map((r) => asInvoice(r, String(totals.get(r.id) ?? 0n), Date.now())),
    payments,
    balance,
    ledger,
    lastSync,
    sync,
    readonly: false,
  }
}
export async function getView(): Promise<View> {
  if (!hosted) {
    const res = await fetch("/api/view", { cache: "no-store" })
    if (!res.ok) throw new Error("Server not reachable")
    return res.json()
  }
  if (Date.now() >= next) {
    try {
      await checkNetwork(client)
      const health = await client.getHealth()
      if (ledger > health.latestLedger) throw new Error("Network reset")
      if (ledger < health.oldestLedger) {
        gap = true
        cursor = ""
        ledger = health.oldestLedger
      }
      const page = await readPayments(client, VAULT, cursor ? { cursor } : { startLedger: ledger })
      page.payments.forEach((p) => known.set(p.id, p))
      cursor = page.cursor
      ledger = page.full ? (page.payments.at(-1)?.ledger ?? ledger) : page.latest
      balance =
        (await client.getSACBalance(VAULT, Asset.native(), TESTNET)).balanceEntry?.amount ?? "0"
      sync = page.full ? "Catching up" : gap ? "History gap" : "Live"
      lastSync = Date.now()
      next = Date.now() + (page.full ? 0 : 8000)
    } catch {
      sync = "Offline"
      next = Date.now() + 15000
    }
  }
  return snapshot()
}
export async function post(endpoint: string, data: object) {
  const response = await fetch("/api/" + endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body.error)
  return body
}
export async function create(
  label: string,
  price: string | null,
  hours: number | null,
): Promise<string> {
  const kind = price === null ? "account" : "invoice"
  if (!hosted) return (await post("routes", { kind, label, amount: price, hours })).id
  const amount = price === null ? null : stroops(price).toString()
  const rows = saved()
  const id = crypto.getRandomValues(new BigUint64Array(1))[0].toString()
  if ([...rows, ...demoRequests].some((r) => r.id === id))
    throw new Error("ID collision. Please try again.")
  const ref = (price === null ? "DEP-" : "INV-") + (1047 + rows.length)
  const created = Date.now()
  rows.push({ id, ref, label, amount, created, expires: hours ? created + hours * 3600000 : null })
  localStorage.setItem(storage, JSON.stringify(rows))
  return id
}
