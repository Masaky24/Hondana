// SPDX-License-Identifier: MPL-2.0
// Regression for the v0.2 interface: local source -> details -> reader modes -> history.
// Run against a built package: set HONDANA_TEST_PACKAGE to the candidate folder.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright-core");
const { python, newProfile, bridge, request } = require("./support.cjs");

const profile = newProfile("modos-lector");
const chapterPath = path.join(profile, "local", "Prueba de lectura", "Capitulo 01");
fs.mkdirSync(chapterPath, { recursive: true });
// Four portrait pages so double page can pair them.
execFileSync(python, ["-X", "utf8", "-I", "-c", [
  "import pathlib, struct, sys, zlib",
  "def chunk(kind, data):",
  "    return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))",
  "colors = [(106, 79, 166), (55, 113, 105), (142, 79, 53), (40, 90, 160)]",
  "for index, color in enumerate(colors, 1):",
  "    w, h = 600, 900",
  "    row = b'\\x00' + bytes(color) * w",
  "    data = b'\\x89PNG\\r\\n\\x1a\\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))",
  "    data += chunk(b'IDAT', zlib.compress(row * h)) + chunk(b'IEND', b'')",
  "    (pathlib.Path(sys.argv[1]) / f'{index:03}.png').write_bytes(data)",
].join("\n"), chapterPath], { windowsHide: true });

async function run() {
  const backend = bridge(profile);
  let browser;
  try {
    const base = await backend.ready;
    assert.ok(base, "el puente no publicó su dirección: " + backend.errors());

    // Bridge guards: foreign Origin and out-of-range ids are refused.
    const url = new URL("client/settings", base);
    const foreign = await fetch(url, { method: "POST", headers: { Origin: "http://example.invalid", "Content-Type": "application/json" }, body: "{}" });
    assert.equal(foreign.status, 404); // the bridge hides routes from foreign origins
    const badId = await request(base, "manga", { manga: "99999999999999999999" });
    assert.equal(badId.status, 400);

    browser = await chromium.launch({
      executablePath: process.env.HONDANA_TEST_BROWSER,
      channel: process.env.HONDANA_TEST_BROWSER ? undefined : "msedge",
      headless: true,
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error" || /content security policy/i.test(message.text())) errors.push(message.text());
    });

    await page.goto(base);
    await page.locator("#view").waitFor();
    await page.goto(base + "#/fuente/0");
    await page.locator(".card", { hasText: "Prueba de lectura" }).click();
    await page.locator(".chapter").first().waitFor();
    assert.equal(await page.locator(".chapter").count(), 1);

    // Open the reader from the floating button; default mode is right-to-left.
    await page.locator(".fab").click();
    const now = page.locator("#reader-page-now");
    await page.waitForFunction(() => document.querySelector("#reader-page-total")?.textContent === "4");
    assert.equal(await now.textContent(), "1");
    assert.equal(await page.locator("#reader").getAttribute("data-dir"), "rtl");
    await page.keyboard.press("ArrowLeft");
    await page.waitForFunction(() => document.querySelector("#reader-page-now").textContent === "2");

    // Double page pairs two portrait pages.
    await page.keyboard.press("Home");
    await page.keyboard.press("d");
    await page.keyboard.press("ArrowLeft");
    await page.waitForFunction(() => document.querySelectorAll("#reader-stage .paged img").length === 2);
    await page.keyboard.press("d");

    // Switch to webtoon through the settings sheet.
    await page.locator("#reader-settings-btn").click({ force: true });
    await page.locator("#reader-sheet .chip", { hasText: "Webtoon" }).click();
    await page.locator("#reader-stage .strip-pages").waitFor();
    await page.keyboard.press("Escape"); // close sheet

    // Reading to the end records history.
    await page.keyboard.press("End");
    await page.waitForTimeout(1500);
    await page.keyboard.press("Escape");
    await page.goto(base + "#/historial");
    await page.getByText("Prueba de lectura").first().waitFor();

    // Light theme applies to the document.
    await page.goto(base + "#/mas");
    await page.getByRole("button", { name: "Claro", exact: true }).click();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), "light");

    assert.deepEqual(errors, []);
    console.log("modos-lector: OK");
  } finally {
    if (browser) await browser.close();
    const code = await backend.stop();
    assert.equal(code, 0, "el puente no cerró limpio: " + backend.errors());
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
