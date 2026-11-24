// SPDX-License-Identifier: MPL-2.0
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
    browser = await chromium.launch({ executablePath:process.env.YOMU_TEST_BROWSER,
      channel:process.env.YOMU_TEST_BROWSER ? undefined : "msedge", headless:true });
    const page = await browser.newPage({ viewport:{ width:1200, height:760 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(base);
    await page.getByRole("button", { name:title }).click();
    await page.locator("#chapters button").first().click();
    await page.getByLabel("Modo", { exact:true }).selectOption("webtoon");
    await page.locator(".webtoon-frame").nth(count - 1).waitFor({state:"attached"});
    const start = Date.now();
    const minutes = Number(process.env.YOMU_TEST_LONG_MINUTES || 5);
    let turns = 0;
    let maximumActive = 0;
    do {
      const index = turns % 2 ? (turns * 7) % count : (turns * 3) % count;
      await page.locator("#reader-canvas").evaluate((element, index) => {
        element.scrollTop = element.querySelectorAll(".webtoon-frame")[index].offsetTop - 12;
      }, index);
      await page.waitForFunction((index) => {
        const canvas = document.querySelector("#reader-canvas");
        const image = document.querySelectorAll(".webtoon-frame img")[index];
        return image?.naturalWidth > 0 && document.querySelector("#counter").textContent.startsWith(String(index + 1) + " / ");
      }, index, { timeout:15000 });
      maximumActive = Math.max(maximumActive, await page.locator(".webtoon-frame img[src]").count());
      assert.ok(maximumActive <= 8, "La ventana de carga incluyó demasiadas imágenes");
      turns++;
      await delay(2300);
    } while (Date.now() - start < minutes * 60000);
    await page.getByRole("button", { name:"Abrir capítulo de muestra" }).click();
    await page.waitForFunction(() => document.querySelectorAll(".webtoon-frame").length === 3);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ pages:count, seconds:(Date.now() - start) / 1000, jumps:turns, maximumActive, releasedOnChapterChange:true }));
  } finally {
    if (browser) await browser.close();
    assert.equal(await owned.stop(), 0);
  }
}
run().catch((error) => { console.error(error); process.exitCode = 1; });
