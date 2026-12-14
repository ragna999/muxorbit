import { deriveWAddress, stroops, type Payment } from "@muxorbit/sdk"
import { VAULT } from "../../../packages/sdk/src/demo.ts"

export type Route = {
  id: string
  label: string
  ref: string
  amount: string | null
  created: number
  expires: number | null
}
export type Receipt = Payment & { result: "credited" | "review" | "withdrawal" | "account" }
export type Status = "Paid" | "Overpaid" | "Partial" | "Expired" | "Pending" | "Active"
export type Invoice = Route & {
  address: string
  received: string
  status: Status
  attempts: number
  delivery: string | null
  active: boolean
}
export type View = {
  items: Invoice[]
  payments: Receipt[]
  balance: string | null
  ledger: number
  sync: string
  lastSync: number | null
  readonly: boolean
}
export function summarize(row: Route, received: bigint, now: number): Status {
  if (row.amount === null) return "Active"
  if (received > BigInt(row.amount)) return "Overpaid"
  if (received === BigInt(row.amount)) return "Paid"
  if (row.expires !== null && now >= row.expires) return "Expired"
  return received > 0n ? "Partial" : "Pending"
}

export function classify(route: Route | undefined, p: Payment): Receipt["result"] {
  if (p.direction === "out") return "withdrawal"
  if (!route || p.time < route.created || (route.expires !== null && p.time >= route.expires))
    return "review"
  return route.amount === null ? "account" : "credited"
}

export function asInvoice(r: Route, received: string, now: number): Invoice {
  return {
    ...r,
    address: deriveWAddress(VAULT, r.id),
    received,
    status: summarize(r, BigInt(received), now),
    attempts: 0,
    delivery: null,
    active: false,
  }
}

// Operator-created Testnet payment requests for the live demonstration.
// No paid status or receipt is seeded here.
export const demoRequests: Route[] = [
  {
    id: "1042",
    ref: "DEP-1042",
    label: "Vault verification",
    amount: null,
    created: 1797270080000,
    expires: null,
  },
  {
    id: "1043",
    ref: "INV-1043",
    label: "Studio license",
    amount: stroops("50").toString(),
    created: 1797270205000,
    expires: null,
  },
  {
    id: "1044",
    ref: "INV-1044",
    label: "Team workspace",
    amount: stroops("50").toString(),
    created: 1797270206000,
    expires: null,
  },
  {
    id: "1045",
    ref: "INV-1045",
    label: "API credits",
    amount: stroops("25").toString(),
    created: 1797270207000,
    expires: null,
  },
  {
    id: "1046",
    ref: "INV-1046",
    label: "Creator membership",
    amount: stroops("18").toString(),
    created: 1797270208000,
    expires: null,
  },
]
