import { chromium } from "playwright-core"
import { spawn } from "node:child_process"
import { tmpdir } from "node:os"
import { mkdtempSync } from "node:fs"
import { join } from "node:path"
import assert from "node:assert/strict"

const remote = process.env.DEMO_URL
const root = remote || "http://127.0.0.1:4174/"
const folder = mkdtempSync(join(tmpdir(), "orbit-browser-"))
const app = remote
  ? null
  : spawn(process.execPath, ["--import", "tsx", "apps/api/src/server.ts"], {
      env: { ...process.env, PORT: "4174", MUXORBIT_DATA: folder },
      stdio: "inherit",
    })
const errors: string[] = []
async function exercise() {
  const browser = await chromium.launch({ channel: "chrome", headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 940 } })
    page.on("pageerror", (e) => errors.push(e.message))
    page.on("console", (m) => {
      if (m.type() === "error") console.error(m.text().slice(0, 350))
    })
    page.setDefaultTimeout(9000)
    await page.goto(root)
    const by = (s: string) => page.getByRole("button", { name: s, exact: true })
    await page.getByText("Studio license", { exact: true }).first().waitFor()
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(2700)
    console.log((await page.locator("body").innerText()).slice(0, 780))
    await page.screenshot({ path: join(folder, "overview.png"), fullPage: true })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: join(folder, "mobile.png"), fullPage: true })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await by("New invoice").click()
    await page.getByLabel("Invoice name").fill("Browser check")
    await page.getByLabel("Amount in XLM").fill("0.0000001")
    await by("Create invoice").click()
    const url = await page.getByRole("link", { name: "Checkout" }).getAttribute("href")
    assert(url)
    await page.getByRole("link", { name: "Checkout" }).click()
    await page.getByRole("heading", { name: "Browser check" }).waitFor()
    await page.screenshot({ path: join(folder, "checkout.png"), fullPage: true })
    if (remote) {
      const fresh = await browser.newPage()
      await fresh.goto(url)
      await fresh.getByRole("heading", { name: "Browser check" }).waitFor({ timeout: 9000 })
      await fresh.close()
    }
    await page.getByRole("link", { name: "Dashboard" }).click()
    await page.setViewportSize({ width: 1200, height: 850 })
    await by("Developers").click()
    await page.getByLabel("Decode a W address").fill("bad")
    await page.getByText("Enter a valid W address").waitFor()
    if (!remote) {
      await page.getByText("1 attempt · 1 activation").first().waitFor()
      await by("Replay").first().click()
      await page.getByText("2 attempts · 1 activation").first().waitFor()
    }
    await by("Payments").click()
    await page.locator("summary").first().click()
    await page.getByText("Event ID", { exact: true }).first().waitFor()
    await by("Addresses").click()
    await by("New address").click()
    await page.getByLabel("Address label").fill("New customer")
    await by("Create address").click()
    await page.getByRole("heading", { name: "New customer" }).waitFor()
    await by("Close").click()
    await by("Treasury").click()
    await page.getByText("Owner & treasury", { exact: true }).waitFor()
    assert.deepEqual(errors, [])
    console.log("Browser journeys passed", root)
  } finally {
    console.log("Screenshots:", folder, errors)
    await browser.close()
  }
}
try {
  await new Promise((r) => setTimeout(r, 900))
  await exercise()
} finally {
  app?.kill("SIGTERM")
}
