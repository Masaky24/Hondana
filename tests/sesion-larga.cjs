// SPDX-License-Identifier: MPL-2.0
// Long webtoon session: random jumps across a 40-page chapter must keep the number of
// images in the DOM bounded and never raise page errors. Minutes: HONDANA_TEST_LONG_MINUTES.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");
const { chromium } = require("playwright-core");
const { python, newProfile, bridge } = require("./support.cjs");

const count = 40;
const profile = newProfile("sesion-larga");
const title = "Serie sintética larga";
const chapterDir = path.join(profile, "local", title, "Capitulo");
fs.mkdirSync(chapterDir, { recursive:true });
execFileSync(python, ["-X", "utf8", "-B", "-c", [
  "from PIL import Image", "from pathlib import Path", "import sys",
  "root = Path(sys.argv[1])",
  "for index in range(int(sys.argv[2])):",
  "    with Image.new('RGB', (600, 3500 + (index % 3) * 500), (35 + index, 86, 120)) as image:",
  "        image.save(root / f'{index:03}.png')",
].join("\n"), chapterDir, String(count)], { windowsHide:true });

async function run() {
  const owned = bridge(profile);
  let browser;
  try {
    const base = await owned.ready;
    assert.ok(base);
    browser = await chromium.launch({ executablePath:process.env.HONDANA_TEST_BROWSER,
      channel:process.env.HONDANA_TEST_BROWSER ? undefined : "msedge", headless:true });
    const page = await browser.newPage({ viewport:{ width:1200, height:760 } });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(base + "#/fuente/0");
    await page.locator(".card", { hasText:title }).click();
    await page.locator(".fab").click();
    await page.waitForFunction((count) => document.querySelector("#reader-page-total")?.textContent === String(count), count);
    await page.locator("#reader-settings-btn").click({ force:true });
    await page.locator("#reader-sheet .chip", { hasText:"Webtoon" }).click();
    await page.keyboard.press("Escape");
    await page.locator(".strip-frame").nth(count - 1).waitFor({ state:"attached" });

    const start = Date.now();
    const minutes = Number(process.env.HONDANA_TEST_LONG_MINUTES || 5);
    let turns = 0;
    let maximumActive = 0;
    do {
      const index = turns % 2 ? (turns * 7) % count : (turns * 3) % count;
      await page.locator("#reader-stage").evaluate((stage, index) => {
        stage.scrollTop = stage.querySelectorAll(".strip-frame")[index].offsetTop + 40;
      }, index);
      await page.waitForFunction((index) => {
        const frame = document.querySelectorAll(".strip-frame")[index];
        return frame?.querySelector("img")?.naturalWidth > 0
          && document.querySelector("#reader-page-now").textContent === String(index + 1);
      }, index, { timeout:15000 }).catch(async (error) => {
        const state = await page.evaluate((index) => ({ index, now:document.querySelector("#reader-page-now").textContent,
          img:Boolean(document.querySelectorAll(".strip-frame")[index]?.querySelector("img")),
          top:document.querySelector("#reader-stage").scrollTop }), index);
        throw new Error("Salto sin completar " + JSON.stringify(state) + ": " + error.message);
      });
      maximumActive = Math.max(maximumActive, await page.locator(".strip-frame img").count());
      assert.ok(maximumActive <= 8, "La tira mantuvo demasiadas imágenes en el documento: " + maximumActive);
      turns++;
      await delay(2300);
    } while (Date.now() - start < minutes * 60000);
    await page.keyboard.press("Escape");
    await page.locator("#reader").waitFor({ state:"hidden" });
    assert.equal(await page.locator(".strip-frame").count(), 0, "Cerrar el lector libera la tira");
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ pages:count, seconds:(Date.now() - start) / 1000, jumps:turns, maximumActive }));
  } finally {
    if (browser) await browser.close();
    assert.equal(await owned.stop(), 0);
  }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
