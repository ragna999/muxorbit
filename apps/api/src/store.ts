import { DatabaseSync } from "node:sqlite"
import { randomBytes } from "node:crypto"
import { stroops, type Payment } from "@muxorbit/sdk"
import { VAULT } from "../../../packages/sdk/src/demo.ts"
import { asInvoice, classify, demoRequests, type Route, type Receipt } from "./records.ts"

type Job = { id: string; body: string; attempts: number; state: string; retry: number }
export class Store {
  db: DatabaseSync
  constructor(path = ":memory:", demo = false) {
    this.db = new DatabaseSync(path)
    this.db.exec(`
      PRAGMA journal_mode=WAL;
      PRAGMA busy_timeout=4000;
      CREATE TABLE IF NOT EXISTS routes(
        id TEXT PRIMARY KEY, ref TEXT NOT NULL UNIQUE, label TEXT NOT NULL, amount TEXT,
        created INTEGER NOT NULL, expires INTEGER,received TEXT NOT NULL DEFAULT '0');
      CREATE TABLE IF NOT EXISTS receipts(id TEXT PRIMARY KEY, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS outbox(id TEXT PRIMARY KEY,body TEXT NOT NULL,
        attempts INTEGER DEFAULT 0,state TEXT DEFAULT 'queued',retry INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, activated INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS gaps(first_ledger INTEGER PRIMARY KEY,last_ledger INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS checkpoints(vault TEXT PRIMARY KEY,cursor TEXT, ledger INTEGER NOT NULL);`)
    if (demo) for (const r of demoRequests) if (!this.route(r.id)) this.add(r)
  }
  route(id: string) {
    return this.db.prepare("SELECT * FROM routes WHERE id=?").get(id) as
      (Route & { received: string }) | undefined
  }
  add(r: Route) {
    this.db
      .prepare("INSERT INTO routes(id,ref,label,amount,created,expires) VALUES (?,?,?,?,?,?)")
      .run(r.id, r.ref, r.label, r.amount, r.created, r.expires)
    return r.id
  }
  create(name: string, price: string | null, hours: number | null) {
    const label = name.trim()
    if (!label || label.length > 64) throw new Error("Enter a label up to 64 characters")
    const created = Date.now()
    if (hours !== null && (!Number.isInteger(hours) || hours < 1 || hours > 720))
      throw new Error("Invalid expiration")
    const amount = price === null ? null : stroops(price).toString()
    let id: string
    do {
      id = randomBytes(8).readBigUInt64BE().toString()
    } while (this.route(id))
    const row = this.db.prepare("SELECT coalesce(max(rowid),0) AS n FROM routes").get()!
    const ref = (amount === null ? "DEP-" : "INV-") + (1042 + Number(row.n))
    return this.add({
      id,
      ref,
      label,
      amount,
      created,
      expires: amount && hours ? created + hours * 3600000 : null,
    })
  }
  markGap(first: number, last: number) {
    this.db.prepare("INSERT OR IGNORE INTO gaps VALUES (?,?)").run(first, last)
  }
  hasGap() {
    return !!this.db.prepare("SELECT 1 FROM gaps LIMIT 1").get()
  }
  position() {
    return this.db.prepare("SELECT * FROM checkpoints WHERE vault=?").get(VAULT) as
      { cursor: string | null; ledger: number } | undefined
  }
  ingest(payments: Payment[], cursor: string | null, ledger: number) {
    this.db.exec("BEGIN IMMEDIATE")
    try {
      for (const p of payments) {
        if (
          (p.direction === "in" ? p.to : p.from) !== VAULT ||
          p.from === p.to ||
          BigInt(p.amount) <= 0n
        )
          continue
        const row = p.mux === null ? undefined : this.route(p.mux)
        const result = classify(row, p)
        const inserted = this.db
          .prepare("INSERT OR IGNORE INTO receipts VALUES (?,?)")
          .run(p.id, JSON.stringify({ ...p, result }))
        if (!inserted.changes || !row || (result !== "credited" && result !== "account")) continue
        const total = BigInt(row.received) + BigInt(p.amount)
        this.db.prepare("UPDATE routes SET received=? WHERE id=?").run(total.toString(), row.id)
        if (
          row.amount !== null &&
          BigInt(row.received) < BigInt(row.amount) &&
          total >= BigInt(row.amount)
        ) {
          const body = JSON.stringify({
            type: "invoice.paid",
            eventId: "paid:" + VAULT + ":" + row.id,
            invoice: row.ref,
            id: row.id,
            received: total.toString(),
            asset: "XLM",
            network: "testnet",
            hash: p.hash,
          })
          this.db.prepare("INSERT INTO outbox(id,body) VALUES (?,?)").run(row.id, body)
        }
      }
      this.db
        .prepare("INSERT OR REPLACE INTO checkpoints VALUES (?,?,?)")
        .run(VAULT, cursor, ledger)
      this.db.exec("COMMIT")
    } catch (e) {
      this.db.exec("ROLLBACK")
      throw e
    }
  }
  replay(id: string) {
    const changed = this.db
      .prepare(
        "UPDATE outbox SET state='queued',retry=0 WHERE id=? AND state IN ('delivered','failed')",
      )
      .run(id)
    if (!changed.changes) throw new Error("No completed delivery to replay")
  }
  due(now = Date.now()) {
    return this.db
      .prepare("SELECT * FROM outbox WHERE state='queued' AND retry<=? ORDER BY rowid LIMIT 5")
      .all(now) as Job[]
  }
  finish(job: Job, ok: boolean) {
    const state = ok ? "delivered" : job.attempts >= 4 ? "failed" : "queued"
    this.db
      .prepare("UPDATE outbox SET attempts=attempts+1,state=?,retry=? WHERE id=?")
      .run(state, Date.now() + 1000 * 2 ** Math.min(job.attempts, 5), job.id)
  }
  activate(id: string, body: string) {
    const job = this.db.prepare("SELECT body FROM outbox WHERE id=?").get(id)
    if (!job || job.body !== body) throw new Error("Unknown notification")
    return (
      this.db.prepare("INSERT OR IGNORE INTO orders VALUES (?,?)").run(id, Date.now()).changes === 1
    )
  }
  view(now = Date.now()) {
    const rows = this.db
      .prepare(
        `SELECT r.*,coalesce(o.attempts,0) AS attempts,o.state AS delivery,a.activated
      FROM routes r LEFT JOIN outbox o USING(id) LEFT JOIN orders a USING(id) ORDER BY r.created DESC`,
      )
      .all() as (Route & {
      received: string
      attempts: number
      delivery: string | null
      activated: number | null
    })[]
    const payments = this.db
      .prepare("SELECT json FROM receipts ORDER BY rowid DESC")
      .all()
      .map((r) => JSON.parse(String(r.json)) as Receipt)
    return {
      items: rows.map(({ attempts, delivery, activated, ...r }) => ({
        ...asInvoice(r, r.received, now),
        attempts,
        delivery,
        active: activated !== null,
      })),
      payments,
    }
  }
}
