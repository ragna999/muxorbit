import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk"
import {
  TESTNET,
  buildTransferToWAddress,
  buildWithdraw,
  checkNetwork,
  server,
} from "@muxorbit/sdk"
import { VAULT, OWNER } from "../../../packages/sdk/src/demo.ts"

export type Wallet = { address: string; demo?: Keypair }
const rpc = server()
export async function connect(guest: boolean): Promise<Wallet> {
  if (guest) {
    await checkNetwork(rpc)
    const demo = Keypair.random()
    await rpc.requestAirdrop(demo.publicKey())
    return { address: demo.publicKey(), demo }
  }
  const extension = await import("@stellar/freighter-api")
  if (!(await extension.isConnected()).isConnected)
    throw new Error("Install a Freighter-compatible wallet or use a temporary Testnet wallet.")
  const access = await extension.requestAccess()
  if (!access.address || access.error) throw new Error("Wallet connection declined")
  await requireTestnet()
  return { address: access.address }
}
async function requireTestnet() {
  const extension = await import("@stellar/freighter-api")
  const n = await extension.getNetwork()
  if (n.networkPassphrase !== TESTNET)
    throw new Error("Switch the wallet network to Stellar Testnet.")
}
export async function submit(wallet: Wallet, target: string, amount: string, withdraw = false) {
  if (withdraw && wallet.address !== OWNER) throw new Error("Only the vault owner can withdraw.")
  const tx = withdraw
    ? await buildWithdraw(rpc, wallet.address, VAULT, amount)
    : await buildTransferToWAddress(rpc, wallet.address, target, amount)
  let signed: ReturnType<typeof TransactionBuilder.fromXDR> = tx
  if (wallet.demo) tx.sign(wallet.demo)
  else {
    const extension = await import("@stellar/freighter-api")
    await requireTestnet()
    const result = await extension.signTransaction(tx.toXDR(), {
      networkPassphrase: TESTNET,
      address: wallet.address,
    })
    if (result.error || !result.signedTxXdr) throw new Error("Signature cancelled")
    signed = TransactionBuilder.fromXDR(result.signedTxXdr, TESTNET)
    if (!signed.hash().every((byte, i) => tx.hash()[i] === byte))
      throw new Error("Transaction changed while signing")
  }
  const result = await rpc.sendTransaction(signed)
  if (!["PENDING", "DUPLICATE"].includes(result.status))
    throw new Error("Testnet did not accept this transaction. Check balance and network.")
  return result.hash
}
export async function confirmation(hash: string) {
  return (await rpc.getTransaction(hash)).status
}
