// Explicit opt-in. This test makes one irreversible Testnet transaction.
import { chromium } from "playwright-core"
import assert from "node:assert/strict"
if (process.argv[2] !== "--confirm-testnet")
  throw new Error("Pass --confirm-testnet to send one Testnet XLM")
const browser = await chromium.launch({ channel: "chrome", headless: true })
const merchant = await browser.newPage()
const buyer = await browser.newPage({ viewport: { width: 390, height: 844 } })
try {
  const root = "https://muxorbit.vercel.app/"
  await merchant.goto(root)
  await merchant.getByText(/Synced to ledger/).waitFor()
  await merchant.getByRole("button", { name: "New invoice", exact: true }).click()
  await merchant.getByLabel("Invoice name").fill("Browser receipt")
  await merchant.getByLabel("Amount in XLM").fill("1")
  await merchant.getByRole("button", { name: "Create invoice", exact: true }).click()
  const link = await merchant.getByRole("link", { name: "Checkout" }).getAttribute("href")
  assert(link && link.startsWith(root + "#/pay/"))
  console.log("New Testnet invoice", link)
  await buyer.goto(link)
  await buyer.getByText(/Synced to ledger/).waitFor()
  await buyer.getByRole("button", { name: "Connect wallet" }).last().click()
  await buyer.getByRole("button", { name: "Try a Testnet wallet" }).click()
  await buyer.getByRole("button", { name: "Pay 1 XLM", exact: true }).click({ timeout: 30000 })
  for (const tab of [buyer, merchant]) {
    await tab.locator(".badge.Paid").filter({ hasText: "Paid" }).last().waitFor({ timeout: 40000 })
    await tab.getByText("1 XLM received", { exact: false }).first().waitFor({ timeout: 30000 })
  }
  await buyer.locator(".payments summary").first().click()
  const tx = await buyer.locator(".payments a").first().getAttribute("href")
  console.log("Buyer + merchant both saw the payment", tx)
} catch (e) {
  console.error((await buyer.locator("body").innerText()).slice(-800))
  throw e
} finally {
  await browser.close()
}
