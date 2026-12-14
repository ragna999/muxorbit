import React, { useState, useEffect, useRef, useCallback } from "react"
import { createRoot } from "react-dom/client"
import { QRCodeSVG } from "qrcode.react"
import {
  LayoutDashboard,
  ReceiptText,
  ArrowLeftRight,
  Wallet,
  CodeXml,
  ArrowUpRight,
  ArrowDownLeft,
  Copy,
  Check,
  Plus,
  X,
  ChevronRight,
  ChevronDown,
  ExternalLink,
  Search,
  RefreshCw,
  Menu,
  BookOpen,
  Landmark,
  AtSign,
  ArrowLeft,
  Orbit,
  Link2,
  Info,
  Unplug,
} from "lucide-react"
import { formatXLM, parseWAddress, deriveWAddress, stroops } from "@muxorbit/sdk"
import { OWNER, VAULT, TREASURY, DEPLOY } from "../../../packages/sdk/src/demo.ts"
import type { Invoice, View, Receipt } from "../../api/src/records.ts"
import { Brand, Planet, Progress, amount } from "./visual"
import { getView, hosted, create, link, post, snapshot } from "./data"
import { submit, confirmation, connect, type Wallet as Account } from "./wallet"
import "./style.css"

const docs = "https://github.com/ragna999/muxorbit"
const explorer = "https://stellar.expert/explorer/testnet/tx/"
const nav = [
  { name: "Overview", icon: LayoutDashboard },
  { name: "Invoices", icon: ReceiptText },
  { name: "Payments", icon: ArrowLeftRight },
  { name: "Addresses", icon: AtSign },
  { name: "Treasury", icon: Landmark },
  { name: "Developers", icon: CodeXml },
]
const short = (s: string) => s.slice(0, 7) + "…" + s.slice(-6)
const when = (time: number) =>
  new Date(time).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric" })
const message = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong")
function CopyButton({ value, label }: { value: string; label?: string }) {
  const [copied, set] = useState(false)
  return (
    <button
      aria-label={label || "Copy address"}
      className={label ? "button" : "icon"}
      title={label || "Copy address"}
      onClick={async (e) => {
        e.stopPropagation()
        try {
          await navigator.clipboard.writeText(value)
          set(true)
          setTimeout(() => set(false), 1600)
        } catch {
          window.prompt("Copy this value", value)
        }
      }}
    >
      {copied ? <Check /> : label ? <Link2 /> : <Copy />}
      {copied && label ? "Copied" : label}
    </button>
  )
}
function Code({ text }: { text: string }) {
  return (
    <div className="code">
      <code>{text}</code>
      <CopyButton value={text} />
    </div>
  )
}
function Status({ name }: { name: string }) {
  return (
    <span className={"badge " + name}>
      <i />
      {name}
    </span>
  )
}
function Tx({ hash }: { hash: string }) {
  return (
    <a className="external" href={explorer + hash} target="_blank" rel="noreferrer">
      {short(hash)} <ExternalLink />
    </a>
  )
}

function Payments({ rows, items }: { rows: Receipt[]; items: Invoice[] }) {
  return (
    <div className="payments">
      {!rows.length && <p className="empty">No transfers yet</p>}
      {rows.map((p) => (
        <details key={p.id}>
          <summary>
            <span className={"symbol " + p.direction}>
              {p.direction === "in" ? <ArrowDownLeft /> : <ArrowUpRight />}
            </span>
            <div className="flex">
              <b>
                {p.result === "withdrawal"
                  ? "Treasury withdrawal"
                  : p.result === "review"
                    ? "Needs review"
                    : items.find((i) => i.id === p.mux)?.label || "Deposit"}
              </b>
              <small>
                {when(p.time)} · Ledger {p.ledger}
              </small>
            </div>
            <strong>
              {p.direction === "in" ? "+" : "−"}
              {amount(p.amount)} XLM
            </strong>
            <ChevronDown />
          </summary>
          <div className="receipt">
            <div className="row">
              <span>Transaction</span>
              <Tx hash={p.hash} />
            </div>
            <div className="row">
              <span>Routing ID</span>
              <code>{p.mux ?? "None"}</code>
            </div>
            <div className="row">
              <span>Closed at</span>
              <code>{new Date(p.time).toISOString()}</code>
            </div>
            <small>Event ID</small>
            <Code text={p.id} />
            <small>From</small>
            <Code text={p.from} />
            <small>To</small>
            <Code text={p.to} />
          </div>
        </details>
      ))}
    </div>
  )
}

function Invoices({
  items,
  open,
  all,
  compact = false,
  accounts = false,
}: {
  items: Invoice[]
  open: (id: string) => void
  all?: () => void
  compact?: boolean
  accounts?: boolean
}) {
  const [filter, setFilter] = useState("All")
  const [query, setQuery] = useState("")
  const rows = items
    .filter(
      (i) =>
        (filter === "All" || i.status === filter) &&
        [i.ref, i.label, i.id, i.address].join(" ").toLowerCase().includes(query.toLowerCase()),
    )
    .slice(0, compact ? 5 : undefined)
  return (
    <section className="panel list">
      <div className="row listHead">
        {compact ? (
          <>
            <h3>Recent invoices</h3>
            <button className="text" onClick={all}>
              View all <ChevronRight />
            </button>
          </>
        ) : (
          <>
            <div className="search">
              <Search />
              <input
                placeholder={accounts ? "Search addresses" : "Search invoices"}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            {!accounts && (
              <select
                aria-label="Status"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                {["All", "Paid", "Partial", "Pending", "Overpaid", "Expired"].map((x) => (
                  <option key={x} value={x}>
                    {x === "All" ? "All statuses" : x}
                  </option>
                ))}
              </select>
            )}
          </>
        )}
      </div>
      <div className="table">
        <div className="tr head">
          <span>{accounts ? "Label" : "Invoice"}</span>
          <span>Address</span>
          <span>Received{accounts ? "" : " / Total"}</span>
          <span>Status</span>
          <span>Created</span>
          <span />
        </div>
        {rows.map((i) => (
          <div className="tr bodyrow" key={i.id} onClick={() => open(i.id)}>
            <button
              className="item"
              onClick={(e) => {
                e.stopPropagation()
                open(i.id)
              }}
            >
              <span className={"tile c" + Number(BigInt(i.id) % 5n)}>
                {i.label
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((s) => s.charAt(0))
                  .join("")
                  .toUpperCase()}
              </span>
              <span>
                <b>{i.label}</b>
                <small>{i.ref}</small>
              </span>
            </button>
            <div className="mono">
              {short(i.address)}
              <CopyButton value={i.address} />
            </div>
            <div className="numbers">
              <b>{formatXLM(i.received)}</b>
              {i.amount && " / " + formatXLM(i.amount)} XLM
            </div>
            <div>
              <Status name={i.status} />
            </div>
            <span className="date">{when(i.created)}</span>
            <ChevronRight />
          </div>
        ))}
        {!rows.length && (
          <div className="empty">No matching {accounts ? "addresses" : "invoices"}</div>
        )}
      </div>
    </section>
  )
}

function Tools({ items, refresh }: { items: Invoice[]; refresh: () => void }) {
  const [address, setAddress] = useState(items[0]?.address ?? "")
  const [id, setId] = useState("1042")
  const [notice, setNotice] = useState("")
  let decoded, encoded
  try {
    decoded = parseWAddress(address)
  } catch {}
  try {
    encoded = deriveWAddress(VAULT, id)
  } catch {}
  return (
    <div className="stack">
      <section className="panel pad stack">
        <h3>Address inspector</h3>
        <label>
          Decode a W address
          <input value={address} onChange={(e) => setAddress(e.target.value.trim())} />
        </label>
        {decoded ? (
          <>
            <Code text={decoded.contractId} />
            <div className="row">
              <span>Routing ID</span>
              <code>{decoded.muxedId.toString()}</code>
            </div>
          </>
        ) : (
          <small>Enter a valid W address</small>
        )}
        <label>
          Build an address for this vault
          <input value={id} inputMode="numeric" onChange={(e) => setId(e.target.value)} />
        </label>
        {encoded ? (
          <>
            <Code text={encoded} />
            <Code text={'deriveWAddress("' + VAULT + '", "' + id + '")'} />
          </>
        ) : (
          <small>Enter an unsigned 64-bit integer</small>
        )}
      </section>
      <section className="panel pad stack">
        <h3>Store fulfillment</h3>
        {hosted ? (
          <p>
            Run the local demo to test signed HTTP delivery, retries and order activation.{" "}
            <a href={docs + "#how-to-run"}>Setup instructions ↗</a>
          </p>
        ) : (
          <>
            <p>
              The sample store activates each paid order once. Replay a notification to check the
              delivery count.
            </p>
            {items
              .filter((i) => i.delivery)
              .map((i) => (
                <div className="row wrap" key={i.id}>
                  <b>{i.ref}</b>
                  <span>
                    {i.attempts} {i.attempts === 1 ? "attempt" : "attempts"} · {i.active ? 1 : 0}{" "}
                    activation
                  </span>
                  <button
                    className="button"
                    disabled={i.delivery === "queued"}
                    onClick={async () => {
                      try {
                        await post("replay", { id: i.id })
                        setNotice("Replay queued for " + i.ref)
                        refresh()
                      } catch (e) {
                        setNotice(message(e))
                      }
                    }}
                  >
                    <RefreshCw />
                    Replay
                  </button>
                </div>
              ))}
            {notice && <small>{notice}</small>}
          </>
        )}
      </section>
    </div>
  )
}

function NewRequest({ account, done }: { account: boolean; done: (id: string) => void }) {
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault()
        const fields = new FormData(e.currentTarget)
        try {
          setBusy(true)
          const label = String(fields.get("label")).trim()
          if (!label) throw new Error("A label is required")
          const id = await create(
            label,
            account ? null : String(fields.get("amount")),
            Number(fields.get("expiry")) || null,
          )
          done(id)
        } catch (e) {
          setError(message(e))
        } finally {
          setBusy(false)
        }
      }}
    >
      <label>
        {account ? "Address label" : "Invoice name"}
        <input
          name="label"
          maxLength={64}
          placeholder={account ? "e.g. Consulting" : "e.g. Product design"}
          autoFocus
          required
        />
      </label>
      {!account && (
        <>
          <label>
            Amount in XLM
            <input placeholder="0.00" name="amount" inputMode="decimal" required />
          </label>
          <label>
            Expires
            <select name="expiry" defaultValue="24">
              <option value="">Never</option>
              <option value="1">In one hour</option>
              <option value="24">In 24 hours</option>
              <option value="168">In 7 days</option>
            </select>
          </label>
        </>
      )}
      <p>
        Each {account ? "label" : "invoice"} gets a new W address. All funds go to the same Testnet
        vault.{" "}
        {hosted
          ? "This request is saved in this browser."
          : "This request is saved on this device."}
      </p>
      {error && <p className="error">{error}</p>}
      <button disabled={busy} className="button primary">
        {account ? "Create address" : "Create invoice"}
      </button>
    </form>
  )
}

function Pay({
  row,
  wallet,
  openWallet,
  withdraw = false,
  after,
}: {
  row?: Invoice
  wallet: Account | null
  openWallet: () => void
  withdraw?: boolean
  after: () => void
}) {
  const remaining = row?.amount ? BigInt(row.amount) - BigInt(row.received) : 0n
  const [value, setValue] = useState(remaining > 0n ? formatXLM(remaining) : "")
  const [pending, setPending] = useState(false)
  const [info, setInfo] = useState("")
  const [hash, setHash] = useState("")
  const storageKey = "pending:" + (row?.id ?? "treasury")
  useEffect(() => {
    let stopped = false
    const previous = sessionStorage.getItem(storageKey)
    if (!previous) return
    setPending(true)
    setHash(previous)
    setInfo("Waiting for Testnet confirmation…")
    let timer: number
    async function wait() {
      try {
        const status = await confirmation(previous!)
        if (stopped) return
        if (status === "SUCCESS" || status === "FAILED") {
          sessionStorage.removeItem(storageKey)
          setInfo(
            status === "SUCCESS"
              ? "Confirmed on Testnet. Review the receipt before paying again."
              : "Transaction failed.",
          )
          setPending(false)
          after()
          return
        }
      } catch {
        if (!stopped) setInfo("Confirmation delayed. Check the hash before paying again.")
      }
      if (!stopped) timer = window.setTimeout(wait, 3500)
    }
    void wait()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [hash, storageKey])
  const closed = !!row && ["Paid", "Overpaid", "Expired"].includes(row.status)
  const permitted = !withdraw || wallet?.address === OWNER
  useEffect(() => {
    if (row?.amount && remaining > 0n) {
      setValue(formatXLM(remaining))
      setInfo("")
    }
  }, [row?.received])
  return (
    <div className="stack">
      {!closed && (
        <>
          <label>
            {withdraw ? "Withdraw XLM" : "Pay with Testnet XLM"}
            <input
              inputMode="decimal"
              placeholder="0.00"
              value={value}
              disabled={pending}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          {wallet ? (
            <>
              <button
                className="button primary"
                disabled={pending || !permitted || info.startsWith("Confirmed")}
                onClick={async () => {
                  try {
                    const n = stroops(value)
                    if (row?.amount && n > remaining)
                      throw new Error("Amount exceeds remaining balance")
                    setPending(true)
                    setInfo("Preparing transaction…")
                    const tx = await submit(wallet, row?.address ?? TREASURY, value, withdraw)
                    sessionStorage.setItem(storageKey, tx)
                    setHash(tx)
                  } catch (e) {
                    setInfo(message(e))
                    setPending(false)
                  }
                }}
              >
                {pending
                  ? "Confirming…"
                  : withdraw
                    ? "Withdraw to treasury"
                    : "Pay " + (value || "0") + " XLM"}
              </button>
              <small>
                {permitted
                  ? "From " + short(wallet.address)
                  : "Only the vault owner can sign this transaction."}
              </small>
            </>
          ) : (
            <button className="button primary" onClick={openWallet}>
              <Wallet />
              Connect wallet
            </button>
          )}
        </>
      )}
      {info && <p role="status">{info}</p>}
      {hash && <Tx hash={hash} />}
      {!closed && info.startsWith("Confirmed") && (
        <button
          className="text"
          onClick={() => {
            setInfo("")
            setHash("")
            setValue(remaining > 0n ? formatXLM(remaining) : "")
          }}
        >
          New payment
        </button>
      )}
    </div>
  )
}

function Detail({
  item,
  model,
  wallet,
  checkout,
  openWallet,
  refresh,
}: {
  item: Invoice
  model: View
  wallet: Account | null
  checkout: boolean
  openWallet: () => void
  refresh: () => void
}) {
  const due = item.amount ? BigInt(item.amount) - BigInt(item.received) : 0n
  const url = link(item)
  return (
    <div className="stack">
      <div className="row">
        <strong>{item.ref}</strong>
        <Status name={item.status} />
      </div>
      <div className="center">
        <div className="qr">
          <QRCodeSVG size={144} level="M" value={url} />
        </div>
        <h2>{amount(item.amount ? (due > 0n ? due : 0n) : item.received)} XLM</h2>
        <small>
          {item.amount ? "Remaining · " : ""}
          {formatXLM(item.received)} XLM received
        </small>
      </div>
      <div>
        <small>Stellar Testnet · ID {item.id}</small>
        <Code text={item.address} />
      </div>
      {item.expires && <small>Expires {new Date(item.expires).toLocaleString()}</small>}
      {checkout ? (
        <>
          <p className="notice">
            Testnet only. This demo uses a shared vault.{" "}
            {hosted ? "Verify the amount and label supplied in this link." : ""}
          </p>
          <Pay key={item.id} row={item} wallet={wallet} openWallet={openWallet} after={refresh} />
        </>
      ) : (
        <>
          <div className="actions">
            <CopyButton label="Copy link" value={url} />
            <a className="button primary" href={url}>
              Checkout <ArrowUpRight />
            </a>
          </div>
          {!hosted && <small>Checkout links on localhost open on this computer.</small>}
        </>
      )}
      {item.delivery && (
        <div className="row">
          <span>Webhook · {item.delivery}</span>
          <b>{item.active ? "Order active" : "Awaiting delivery"}</b>
        </div>
      )}
      <h3>Payment history</h3>
      <Payments
        rows={model.payments.filter((p) => p.mux === item.id && p.direction === "in")}
        items={model.items}
      />
    </div>
  )
}

function App() {
  const [view, set] = useState<View>(snapshot)
  const [page, choose] = useState("Overview")
  const [hash, setHash] = useState(location.hash)
  const [wallet, setWallet] = useState<Account | null>(null)
  const [connecting, setConnecting] = useState("")
  const [walletError, setWalletError] = useState("")
  const [modal, setModal] = useState("")
  const [menu, setMenu] = useState(false)
  const [hideReview, setHideReview] = useState(false)
  const fetching = useRef(false)
  const refresh = useCallback(async () => {
    if (fetching.current) return
    fetching.current = true
    try {
      set(await getView())
    } catch {
      set((old) => ({ ...old, sync: "Offline" }))
    } finally {
      fetching.current = false
    }
  }, [])
  useEffect(() => {
    void refresh()
    const timer = setInterval(refresh, 2400)
    const change = () => {
      setHash(location.hash)
      setModal("")
      setMenu(false)
      void refresh()
      window.scrollTo(0, 0)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setModal("")
        setMenu(false)
      }
    }
    window.addEventListener("hashchange", change)
    window.addEventListener("keydown", escape)
    return () => {
      clearInterval(timer)
      window.removeEventListener("hashchange", change)
      window.removeEventListener("keydown", escape)
    }
  }, [refresh])
  const detail = view.items.find((i) => i.id === modal)
  const payId = hash.split("?")[0].split("/")[2]
  const checkout = hash.startsWith("#/pay/")
  const request = view.items.find((i) => i.id === payId)
  const invoices = view.items.filter((i) => i.amount !== null)
  const accounts = view.items.filter((i) => i.amount === null)
  const openWallet = () => {
    setWalletError("")
    setModal("Connect wallet")
  }
  const navigate = (name: string) => {
    choose(name)
    setModal("")
    setMenu(false)
    window.scrollTo(0, 0)
  }
  const connectTo = async (demo: boolean) => {
    setConnecting(demo ? "Funding a temporary Testnet wallet…" : "Waiting for extension…")
    setWalletError("")
    try {
      setWallet(await connect(demo))
      setModal("")
    } catch (e) {
      setWalletError(message(e))
    } finally {
      setConnecting("")
    }
  }
  const connection = (
    <button className="button wallet" onClick={openWallet}>
      <Wallet />
      {wallet ? short(wallet.address) : "Connect wallet"}
    </button>
  )
  const network = (
    <span className="network">
      <i />
      Stellar Testnet
    </span>
  )
  const sync = (
    <div className="sync">
      <i className={view.sync === "Live" ? "green" : "orange"} />
      <span>
        {view.sync === "Live" ? "Synced to ledger" : view.sync}{" "}
        <b>#{view.ledger.toLocaleString("en-US")}</b>
      </span>
    </div>
  )
  const warning =
    view.sync !== "Live" && view.sync !== "Connecting" ? (
      <div className="notice">
        <Info /> {view.sync} ·{" "}
        {view.lastSync
          ? "Last synced " + new Date(view.lastSync).toLocaleString()
          : "Showing recorded Testnet receipts"}
        . History may be incomplete.
      </div>
    ) : null
  const newButton = (
    <button
      className="button primary"
      onClick={() => setModal(page === "Addresses" ? "New address" : "New invoice")}
    >
      <Plus />
      {page === "Addresses" ? "New address" : "New invoice"}
    </button>
  )
  const done = async (id: string) => {
    if (hosted) set(snapshot())
    else await refresh()
    setModal(id)
  }
  const showBalance = (
    <div className="hero">
      <Planet />
      <div className="heroData">
        <div className="balanceTitle">
          Vault balance <span className="currency">XLM</span>
        </div>
        <div className="money">
          {view.balance === null ? "—" : amount(view.balance)} <span>XLM</span>
        </div>
        <div className="vaultId">
          {short(VAULT)}
          <CopyButton value={VAULT} />
        </div>
        <div className="actions">
          <button className="button" onClick={() => setModal("New address")}>
            <ArrowDownLeft />
            Receive
          </button>
          <button className="button glass" onClick={() => navigate("Treasury")}>
            <ArrowUpRight />
            Withdraw
          </button>
        </div>
      </div>
    </div>
  )
  return (
    <>
      {checkout ? (
        <div className="checkout">
          <div className="row">
            <Brand />
            {network}
          </div>
          <div className="row wrap">
            <a href="#/" className="text">
              <ArrowLeft />
              Dashboard
            </a>
            {connection}
          </div>
          {warning}
          <section className="panel pad stack">
            {request ? (
              <>
                <h2>{request.label}</h2>
                <Detail
                  item={request}
                  model={view}
                  checkout
                  wallet={wallet}
                  openWallet={openWallet}
                  refresh={refresh}
                />
              </>
            ) : (
              <p>
                {view.sync === "Connecting"
                  ? "Looking up invoice…"
                  : "Payment request unavailable. Verify the checkout link."}
              </p>
            )}
          </section>
          {sync}
        </div>
      ) : (
        <div className="shell">
          {menu && <div className="shade phone" onClick={() => setMenu(false)} />}
          <aside className={menu ? "open" : ""}>
            <Brand />
            <div className="space">
              <span className="avatar">M</span>
              <div>
                <b>Merchant demo</b>
                <small>{hosted ? "Browser workspace" : "Local workspace"}</small>
              </div>
            </div>
            <nav>
              {nav.map(({ name, icon: Icon }, i) => (
                <React.Fragment key={name}>
                  {(i === 0 || i === 4) && (
                    <div className="caption">{i === 0 ? "Workspace" : "Tools"}</div>
                  )}
                  <button className={page === name ? "chosen" : ""} onClick={() => navigate(name)}>
                    <Icon />
                    {name}
                  </button>
                </React.Fragment>
              ))}
            </nav>
            <div className="asideBottom">
              <a href={docs} target="_blank" rel="noreferrer">
                <BookOpen />
                Documentation
                <ArrowUpRight />
              </a>
              <div className="networkCard">
                {network}
                <small>{hosted ? "Browser-only demo" : "Local worker"} · XLM</small>
              </div>
            </div>
          </aside>
          <main>
            <header>
              <div className="crumb">
                <button aria-label="Menu" className="icon phone" onClick={() => setMenu(true)}>
                  <Menu />
                </button>
                <span className="desktop">Workspace</span>
                <ChevronRight className="desktop" />
                <b>{page}</b>
              </div>
              <div className="actions">
                {network}
                {connection}
              </div>
            </header>
            <article>
              <div className="row intro">
                <div>
                  <h1>{page}</h1>
                  {sync}
                </div>
                {page !== "Treasury" && page !== "Developers" && newButton}
              </div>
              {warning}
              {page === "Overview" && (
                <>
                  <div className="cards">
                    {showBalance}
                    <Progress items={invoices} />
                  </div>
                  <Invoices
                    compact
                    items={invoices}
                    open={setModal}
                    all={() => navigate("Invoices")}
                  />
                </>
              )}
              {page === "Invoices" && <Invoices items={invoices} open={setModal} />}
              {page === "Addresses" && (
                <>
                  <p>
                    Reusable addresses group deposits by label. Use a new invoice for each order.
                  </p>
                  <Invoices items={accounts} accounts open={setModal} />
                </>
              )}
              {page === "Payments" && (
                <section className="panel pad stack">
                  <div className="row">
                    <h3>Transfer history</h3>
                    <button className="text" onClick={() => setHideReview(!hideReview)}>
                      {hideReview ? "Show all" : "Needs review"}
                    </button>
                  </div>
                  <Payments
                    rows={view.payments.filter((p) => !hideReview || p.result === "review")}
                    items={view.items}
                  />
                </section>
              )}
              {page === "Treasury" && (
                <>
                  <section className="panel pad stack">
                    <div className="row">
                      <h3>Available balance</h3>
                      <h2>{amount(view.balance ?? "0")} XLM</h2>
                    </div>
                    <p>
                      Only the owner can sign a withdrawal. The vault sends XLM to the fixed
                      treasury address below.
                    </p>
                    <small>Vault contract</small>
                    <Code text={VAULT} />
                    <small>Owner &amp; treasury</small>
                    <Code text={TREASURY} />
                    <div className="row">
                      <span>Deployment</span>
                      <Tx hash={DEPLOY} />
                    </div>
                    <Pay wallet={wallet} openWallet={openWallet} withdraw after={refresh} />
                  </section>
                  <section className="panel pad stack">
                    <h3>Withdrawals</h3>
                    <Payments
                      items={view.items}
                      rows={view.payments.filter((p) => p.direction === "out")}
                    />
                  </section>
                </>
              )}
              {page === "Developers" && <Tools items={view.items} refresh={refresh} />}
              <footer>
                <span>Testnet only · No real funds</span>
                <a href={docs + "/blob/main/docs/testnet.json"} target="_blank" rel="noreferrer">
                  Testnet evidence <ExternalLink />
                </a>
              </footer>
            </article>
          </main>
        </div>
      )}
      {modal && (
        <div
          className="shade"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModal("")
          }}
        >
          <section className="modal stack" role="dialog" aria-modal="true" aria-label={modal}>
            <div className="row">
              <h2>{detail?.label ?? (wallet && modal === "Connect wallet" ? "Wallet" : modal)}</h2>
              <button className="icon" aria-label="Close" onClick={() => setModal("")}>
                <X />
              </button>
            </div>
            {modal === "Connect wallet" ? (
              wallet ? (
                <>
                  <Code text={wallet.address} />
                  <p>
                    {wallet.demo
                      ? "Temporary wallet. This key is held in memory until disconnect or refresh."
                      : "Connected through your browser extension."}
                  </p>
                  <button
                    className="button"
                    onClick={() => {
                      setWallet(null)
                      setModal("")
                    }}
                  >
                    <Unplug />
                    Disconnect
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="button primary"
                    disabled={!!connecting}
                    onClick={() => connectTo(false)}
                  >
                    <Wallet />
                    Varial / Freighter
                  </button>
                  <button
                    className="button"
                    disabled={!!connecting}
                    onClick={() => connectTo(true)}
                  >
                    <Orbit />
                    Try a Testnet wallet
                  </button>
                  <p>
                    Friendbot funds a temporary wallet with free Testnet XLM. Its key stays in this
                    tab until refresh. Never send real funds.
                  </p>
                  {connecting && <p>{connecting}</p>}
                  {walletError && <p className="error">{walletError}</p>}
                </>
              )
            ) : detail ? (
              <Detail
                item={detail}
                model={view}
                checkout={false}
                wallet={wallet}
                openWallet={openWallet}
                refresh={refresh}
              />
            ) : modal.startsWith("New") ? (
              <NewRequest account={modal === "New address"} done={done} />
            ) : (
              <small>Loading…</small>
            )}
          </section>
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById("root")!).render(<App />)
