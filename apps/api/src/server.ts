import { createServer, type IncomingMessage } from "node:http"
import { randomBytes } from "node:crypto"
import { mkdirSync, readFileSync } from "node:fs"
import { extname, resolve, sep } from "node:path"
import { Store } from "./store.ts"
import { deliver, Indexer, receive } from "./worker.ts"
import archive from "../../../docs/testnet.json" with { type: "json" }

const port = Number(process.env.PORT || 4173)
const host = "127.0.0.1"
const url = "http://" + host + ":" + port
const assets = resolve("apps/web/dist")
const folder = process.env.MUXORBIT_DATA || ".local"
mkdirSync(folder, { recursive: true, mode: 0o700 })
const store = new Store(resolve(folder, "testnet.sqlite"), true)
if (!store.position())
  store.ingest(
    archive.events.map((p) => ({ ...p, direction: p.direction === "in" ? "in" : "out" })),
    null,
    archive.latest,
  )
const worker = new Indexer(store)
worker.balance = archive.balance
const key = randomBytes(32).toString("hex")
const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
}
async function read(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > 8192) throw new Error("Request too large")
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString("utf8")
}

const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store")
  res.setHeader("X-Content-Type-Options", "nosniff")
  res.setHeader("X-Frame-Options", "DENY")
  res.setHeader("Content-Type", "application/json")
  const respond = (code: number, obj: unknown) => {
    res.statusCode = code
    res.end(JSON.stringify(obj))
  }
  try {
    if (![host + ":" + port, "localhost:" + port].includes(req.headers.host ?? ""))
      return respond(403, { error: "Local access only" })
    const path = new URL(req.url ?? "/", url).pathname
    if (req.method === "GET" && path === "/api/view") {
      return respond(200, {
        ...store.view(),
        sync: worker.sync,
        lastSync: worker.lastSync,
        ledger: store.position()?.ledger,
        balance: worker.balance,
        readonly: false,
      })
    }
    if (req.method === "POST" && path === "/api/shop") {
      const body = await read(req)
      try {
        const created = receive(
          store,
          key,
          String(req.headers["x-orbit-time"]),
          String(req.headers["x-orbit-signature"]),
          body,
        )
        return respond(200, { created })
      } catch {
        return respond(401, { error: "Invalid notification" })
      }
    }
    if (req.method === "POST") {
      if (
        req.headers.origin !== "http://" + req.headers.host ||
        req.headers["content-type"] !== "application/json"
      )
        return respond(403, { error: "Origin mismatch" })
      const data = JSON.parse(await read(req))
      if (path === "/api/routes") {
        if (typeof data.label !== "string" || !["invoice", "account"].includes(data.kind))
          throw new Error("Invalid request")
        if (data.kind === "invoice" && typeof data.amount !== "string")
          throw new Error("Missing amount")
        return respond(201, {
          id: store.create(
            data.label,
            data.kind === "account" ? null : data.amount,
            data.hours ?? null,
          ),
        })
      }
      if (path === "/api/replay") {
        store.replay(data.id)
        return respond(202, { queued: true })
      }
    }
    if (req.method === "GET") {
      const file = resolve(assets, "." + (path === "/" ? "/index.html" : path))
      const type = types[extname(file)]
      if (file.startsWith(assets + sep) && type) {
        try {
          const content = readFileSync(file)
          res.setHeader("Content-Type", type)
          res.end(content)
          return
        } catch {}
      }
    }
    respond(404, { error: "Not found" })
  } catch (e) {
    respond(400, { error: e instanceof Error ? e.message : "Invalid request" })
  }
})
async function poll() {
  setTimeout(poll, await worker.poll())
}
async function flush() {
  try {
    await deliver(store, key, url + "/api/shop")
  } finally {
    setTimeout(flush, 1200)
  }
}
server.listen(port, host, () => {
  console.log("MuxOrbit • Stellar Testnet • " + url)
  void poll()
  void flush()
})
