// SPDX-License-Identifier: MPL-2.0
// Border cropping in the reader: white and black margins are cut, blank and full-bleed pages are
// left alone, and webtoon strips only lose their side margins.
// Run against a built package: set HONDANA_TEST_PACKAGE to the candidate folder.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright-core");
const { python, newProfile, bridge } = require("./support.cjs");

const profile = newProfile("recorte-bordes");
const chapterPath = path.join(profile, "local", "Prueba de bordes", "Capitulo 01");
fs.mkdirSync(chapterPath, { recursive: true });
execFileSync(python, ["-X", "utf8", "-c", [
  "import pathlib, random, sys",
  "from PIL import Image, ImageDraw",
  "out = pathlib.Path(sys.argv[1]); random.seed(7)",
  "def page(name, background, box, ink):",
  "    image = Image.new('RGB', (600, 900), background)",
  "    draw = ImageDraw.Draw(image)",
  "    if box:",
  "        draw.rectangle(box, fill=ink)",
  "        for _ in range(400):",  // scan noise inside the art
  "            x = random.randint(box[0], box[2]); y = random.randint(box[1], box[3])",
  "            draw.point((x, y), fill=(255 - ink[0], 255 - ink[1], 255 - ink[2]))",
  "    for _ in range(30):",  // a few specks in the margin must not stop the crop
  "        image.putpixel((random.randint(0, 599), random.randint(0, 899)), (128, 128, 128))",
  "    image.save(out / name)",
  "page('001.png', (255, 255, 255), (60, 90, 539, 809), (40, 60, 140))",   // white margins
  "page('002.png', (0, 0, 0), (100, 50, 499, 849), (200, 150, 90))",       // black margins
  "page('003.png', (255, 255, 255), None, None)",                          // blank page
  "page('004.png', (90, 140, 70), (0, 0, 599, 899), (90, 140, 70))",       // full bleed art
].join("\n"), chapterPath], { windowsHide: true });

const size = (page) => page.evaluate(() => {
  const image = document.querySelector("#reader-stage .paged img");
  return image && image.complete ? [image.naturalWidth, image.naturalHeight] : null;
});

async function run() {
  const backend = bridge(profile);
  let browser;
  try {
    const base = await backend.ready;
    assert.ok(base, "el puente no publicó su dirección: " + backend.errors());
    browser = await chromium.launch({
      executablePath: process.env.HONDANA_TEST_BROWSER,
      channel: process.env.HONDANA_TEST_BROWSER ? undefined : "msedge",
      headless: true,
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (/content security policy/i.test(message.text())) errors.push(message.text()); });

    await page.goto(base + "#/fuente/0");
    await page.locator(".card", { hasText: "Prueba de bordes" }).click();
    await page.locator(".fab").click();
    await page.waitForFunction(() => document.querySelector("#reader-page-total")?.textContent === "4");
    await page.waitForFunction(() => document.querySelector("#reader-stage .paged img")?.complete);
    assert.deepEqual(await size(page), [600, 900], "sin el ajuste la página se muestra entera");

    // Turn cropping on from the reader's settings sheet.
    await page.locator("#reader-settings-btn").click({ force: true });
    await page.locator("#reader-sheet label", { hasText: "Recortar bordes" }).locator("input").check();
    await page.locator("#reader-settings-btn").click({ force: true });

    const expect = [[480, 720], [400, 800], [600, 900], [600, 900]];
    for (let index = 0; index < expect.length; index++) {
      await page.waitForFunction((n) => document.querySelector("#reader-page-now").textContent === String(n), index + 1);
      await page.waitForFunction(() => document.querySelector("#reader-stage .paged img")?.complete);
      const [w, h] = await size(page);
      const [ew, eh] = expect[index];
      // A margin of a few pixels is kept on purpose so line art is never shaved.
      assert.ok(w >= ew && w <= ew + 12 && h >= eh && h <= eh + 12, `página ${index + 1}: ${w}x${h}, se esperaba ~${ew}x${eh}`);
      if (index < expect.length - 1) await page.keyboard.press("ArrowLeft");
    }

    // Webtoon: its own setting, and only the sides go.
    await page.keyboard.press("Home");
    await page.locator("#reader-settings-btn").click({ force: true });
    await page.locator("#reader-sheet .chip", { hasText: "Webtoon" }).click();
    await page.locator("#reader-sheet label", { hasText: "Recortar bordes" }).locator("input").check();
    const first = () => page.evaluate(() => {
      const image = document.querySelector('#reader-stage .strip-frame[data-page="0"].ready img');
      return image && image.complete ? [image.naturalWidth, image.naturalHeight] : null;
    });
    // The toggle redraws the strip; wait for the new first page.
    await page.waitForFunction(() => {
      const image = document.querySelector('#reader-stage .strip-frame[data-page="0"].ready img');
      return image?.complete && image.naturalWidth !== 600;
    }).catch(() => {});
    const [w, h] = await first();
    assert.ok(w >= 480 && w <= 492 && h === 900, `webtoon: ${w}x${h}, se esperaba ~480x900`);

    assert.deepEqual(errors, []);
    console.log("PASS: recorte de bordes blancos y negros, páginas en blanco y a sangre intactas, webtoon solo por los lados.");
  } finally {
    await browser?.close();
    await backend.stop();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
