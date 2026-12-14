import assert from 'node:assert/strict'
import {server,checkNetwork,readPayments,TESTNET,XLM,deriveWAddress,parseWAddress} from '@muxorbit/sdk'
import {VAULT,DEPLOY,FIRST_TRANSFER} from '../packages/sdk/src/demo.ts'
import {Asset} from '@stellar/stellar-sdk'
const client=server()
await checkNetwork(client)
const deploy=await client.getTransaction(DEPLOY)
const first=await client.getTransaction(FIRST_TRANSFER)
assert.equal(deploy.status,'SUCCESS')
assert.equal(first.status,'SUCCESS')
const page=await readPayments(client,VAULT,{startLedger:deploy.ledger})
const transfer=page.payments.find(p=>p.hash===FIRST_TRANSFER)
assert.equal(transfer?.mux,'1042')
assert.equal(transfer.amount,'10000000')
const w=deriveWAddress(VAULT,transfer.mux)
assert.equal(parseWAddress(w).contractId,VAULT)
const balance=await client.getSACBalance(VAULT,Asset.native(),TESTNET)
console.log(JSON.stringify({deployment:DEPLOY,start:deploy.ledger,token:XLM,vault:VAULT,w,events:page.payments,balance:balance.balanceEntry?.amount??"0",latest:balance.latestLedger},null,2))
