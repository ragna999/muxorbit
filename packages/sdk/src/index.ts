import {
  Address,
  Asset,
  Contract,
  Networks,
  StrKey,
  TransactionBuilder,
  encodeMuxedContractAddress,
  extractBaseAddress,
  nativeToScVal,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk"

export const TESTNET = Networks.TESTNET
export const RPC_URL = "https://soroban-testnet.stellar.org"
export const XLM = Asset.native().contractId(TESTNET)
const unit = 10_000_000n

export function stroops(xlm: string): bigint {
  if (typeof xlm !== "string" || !/^(0|[1-9]\d{0,31})(\.\d{1,7})?$/.test(xlm))
    throw new Error("Use a positive XLM amount with up to 7 decimal places")
  const [whole, decimals = ""] = xlm.split(".")
  const n = BigInt(whole) * unit + BigInt(decimals.padEnd(7, "0"))
  if (n <= 0n || n >= 2n ** 127n) throw new Error("Amount is outside the token range")
  return n
}

export function formatXLM(value: string | bigint) {
  const amount = BigInt(value)
  const fraction = (amount % unit).toString().padStart(7, "0").replace(/0+$/, "")
  return (amount / unit).toString() + (fraction ? "." + fraction : "")
}

export function deriveWAddress(vault: string, id: string | bigint) {
  if ((typeof id !== "bigint" && typeof id !== "string") || !/^(0|[1-9]\d{0,19})$/.test(String(id)))
    throw new Error("Use a canonical uint64 ID")
  return encodeMuxedContractAddress(vault, id.toString())
}

export function parseWAddress(w: string) {
  if (!StrKey.isValidMuxedContract(w)) throw new Error("Expected a Stellar W address")
  const address = new Address(w).toScAddress()
  if (address.type !== "scAddressTypeMuxedContract") throw new Error("Expected a muxed contract")
  return { contractId: extractBaseAddress(w), muxedId: BigInt(address.value.id.toString()) }
}

export function server() {
  return new rpc.Server(RPC_URL, { timeout: 15000 })
}
export async function checkNetwork(client: rpc.Server) {
  const network = await client.getNetwork()
  if (network.passphrase !== TESTNET || Number(network.protocolVersion) < 30)
    throw new Error("Expected Stellar Testnet, protocol 30 or newer")
}

export async function buildTransferToWAddress(
  client: rpc.Server,
  from: string,
  to: string,
  xlm: string,
) {
  parseWAddress(to)
  const amount = stroops(xlm)
  await checkNetwork(client)
  return new TransactionBuilder(await client.getAccount(from), {
    fee: "10000",
    networkPassphrase: TESTNET,
  })
    .addSacTransferOperation(to, Asset.native(), amount)
    .setTimeout(120)
    .build()
}

export async function buildWithdraw(client: rpc.Server, from: string, vault: string, xlm: string) {
  const amount = stroops(xlm)
  await checkNetwork(client)
  const tx = new TransactionBuilder(await client.getAccount(from), {
    fee: "10000",
    networkPassphrase: TESTNET,
  })
    .addOperation(new Contract(vault).call("withdraw", nativeToScVal(amount, { type: "i128" })))
    .setTimeout(120)
    .build()
  return client.prepareTransaction(tx)
}

export type Payment = {
  id: string
  hash: string
  ledger: number
  time: number
  from: string
  to: string
  mux: string | null
  amount: string
  direction: "in" | "out"
}

export function parseTransfer(e: rpc.Api.EventResponse, vault: string): Payment | null {
  if (
    e.type !== "contract" ||
    e.contractId?.contractId() !== XLM ||
    e.inSuccessfulContractCall === false ||
    e.topic.length < 3
  )
    return null
  const [action, from, to] = e.topic.slice(0, 3).map((t) => scValToNative(t))
  if (action !== "transfer" || (to !== vault && from !== vault) || from === to) return null
  const data = scValToNative(e.value)
  const amount = typeof data === "bigint" ? data : data?.amount
  const mux = data?.to_muxed_id
  const time = Date.parse(e.ledgerClosedAt)
  if (!Number.isFinite(time) || !e.id || !e.txHash || typeof amount !== "bigint")
    throw new Error("Malformed transfer event")
  if (amount <= 0n) return null
  if (mux != null && (typeof mux !== "bigint" || mux < 0n || mux >= 2n ** 64n))
    throw new Error("Invalid muxed ID")
  return {
    id: e.id,
    hash: e.txHash,
    ledger: e.ledger,
    time,
    from,
    to,
    mux: mux?.toString() ?? null,
    amount: amount.toString(),
    direction: to === vault ? "in" : "out",
  }
}

// Each response cursor covers one page. Persist it with the payments before polling again.
export async function readPayments(
  client: rpc.Server,
  vault: string,
  position: { startLedger: number } | { cursor: string },
) {
  const symbol = nativeToScVal("transfer", { type: "symbol" }).toXDR("base64")
  const contract = new Address(vault).toScVal().toXDR("base64")
  const page = await client.getEvents({
    ...position,
    limit: 100,
    filters: [
      {
        type: "contract",
        contractIds: [XLM],
        topics: [
          [symbol, "*", contract, "**"],
          [symbol, contract, "*", "**"],
        ],
      },
    ],
  })
  return {
    cursor: page.cursor,
    latest: page.latestLedger,
    oldest: page.oldestLedger,
    full: page.events.length === 100,
    payments: page.events.map((e) => parseTransfer(e, vault)).filter((p) => p !== null),
  }
}
