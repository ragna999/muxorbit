import { Keypair, rpc } from "@stellar/stellar-sdk"
import {
  checkNetwork,
  readPayments,
  server,
  parseWAddress,
  deriveWAddress,
  buildTransferToWAddress,
  stroops,
} from "@muxorbit/sdk"
import { VAULT } from "../packages/sdk/src/demo.ts"
import { demoRequests } from "../apps/api/src/records.ts"

const [cmd, arg, amount] = process.argv.slice(2)
const client = server()
async function pay(payer: Keypair, to: string, quantity: string) {
  if (parseWAddress(to).contractId !== VAULT || stroops(quantity) > 500000000n)
    throw new Error("Use this demo vault and up to 50 Testnet XLM per payment.")
  const tx = await buildTransferToWAddress(client, payer.publicKey(), to, quantity)
  tx.sign(payer)
  const submission = await client.sendTransaction(tx)
  console.log("Submitted", quantity, "XLM Testnet", to, submission.hash, submission.status)
  if (!["PENDING", "DUPLICATE"].includes(submission.status))
    throw new Error("Transaction not accepted")
  for (let i = 0; i < 35; i++) {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    const result = await client.getTransaction(submission.hash)
    if (result.status === "FAILED") throw new Error("Transfer failed")
    if (result.status === "SUCCESS") {
      const events = await readPayments(client, VAULT, { startLedger: result.ledger })
      const payment = events.payments.find((p) => p.hash === submission.hash)
      if (
        payment?.mux !== parseWAddress(to).muxedId.toString() ||
        payment.amount !== stroops(quantity).toString()
      )
        throw new Error(
          "Confirmed transaction, event still unverified. Check the hash before retrying.",
        )
      console.log("Verified", payment.id, "in ledger", result.ledger)
      return
    }
  }
  throw new Error("Check the submitted hash before retrying")
}
async function faucet() {
  await checkNetwork(client)
  const payer = Keypair.random()
  await client.requestAirdrop(payer.publicKey())
  return payer
}
if (cmd === "decode") console.log(parseWAddress(arg))
else if (cmd === "address") console.log(deriveWAddress(VAULT, arg))
else if (cmd === "pay" && arg && amount) {
  parseWAddress(arg)
  stroops(amount)
  await pay(await faucet(), arg, amount)
} else if (cmd === "demo" && arg === "--confirm-testnet") {
  // Skip if this set of invoices already received any payments. Never blindly resume after a timeout.
  const { payments, full } = await readPayments(client, VAULT, { startLedger: 6249277 })
  if (full || payments.some((p) => ["1043", "1044", "1045"].includes(p.mux ?? "")))
    throw new Error("Demo already started or history incomplete. Create new invoices instead.")
  const payer = await faucet()
  for (const [id, xlm] of [
    ["1044", "50"],
    ["1043", "20"],
    ["1043", "30"],
    ["1045", "5"],
  ]) {
    if (!demoRequests.some((r) => r.id === id)) throw new Error("Missing invoice")
    await pay(payer, deriveWAddress(VAULT, id), xlm)
  }
} else throw new Error("Usage: pnpm orbit address <id> | decode <W> | pay <W> <Testnet XLM>")
