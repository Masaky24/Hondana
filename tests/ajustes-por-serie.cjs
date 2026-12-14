// SPDX-License-Identifier: MPL-2.0
// Also: the reader skips chapters the list's filters hide, and the tap layouts.
// Per-title reader settings: a title with its own settings keeps them across openings, another
// title keeps following the general ones, and switching it off brings the general values back.
// Run against a built package: set HONDANA_TEST_PACKAGE to the candidate folder.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright-core");
const { python, newProfile, bridge, request } = require("./support.cjs");

const profile = newProfile("ajustes-por-serie");
for (const [title, chapter] of [["Serie Propia", "Capitulo 01"], ["Serie General", "Capitulo 01"], ["Serie General", "Capitulo 02"], ["Serie General", "Capitulo 03"]]) {
  const folder = path.join(profile, "local", title, chapter);
  fs.mkdirSync(folder, { recursive: true });
  execFileSync(python, ["-X", "utf8", "-c", [
    "import pathlib, sys",
    "from PIL import Image",
    "for n in range(1, 4): Image.new('RGB', (600, 900), (60 * n, 90, 150)).save(pathlib.Path(sys.argv[1]) / f'{n:03}.png')",
  ].join("\n"), folder], { windowsHide: true });
}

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

    const open = async (title) => {
      await page.goto(base + "#/fuente/0");
      await page.locator(".card", { hasText: title }).click();
      await page.waitForFunction(() => /#\/manga\/\d+/.test(location.hash));
      const id = Number(new URL(page.url()).hash.match(/\d+/)[0]);
      await page.locator(".fab").click();
      await page.waitForFunction(() => document.querySelector("#reader-page-total")?.textContent === "3");
      return id;
    };
    const close = async () => {
      await page.locator("#reader-back").click({ force: true });
      await page.waitForFunction(() => document.querySelector("#reader")?.hidden !== false || !document.querySelector("#reader-stage img"));
    };
    const sheet = async () => {
      await page.locator("#reader-settings-btn").click({ force: true });
      await page.locator("#reader-sheet .own-settings").waitFor();
    };
    const look = () => page.evaluate(() => ({
      bg: document.querySelector("#reader").dataset.bg,
      fit: document.querySelector("#reader-zoom-label").textContent,
      own: document.querySelector("#reader-sheet .own-settings input")?.checked ?? null,
    }));

    // Title A: own settings, white background and fit to width.
    await open("Serie Propia");
    await sheet();
    assert.equal((await look()).own, false);
    await page.locator("#reader-sheet .own-settings input").check();
    await page.locator("#reader-sheet .chip", { hasText: "Blanco" }).click();
    await page.locator("#reader-sheet .chip", { hasText: "Ajustar al ancho" }).click();
    assert.deepEqual(await look(), { bg: "white", fit: "Ajustar al ancho", own: true });
    await close();

    // Title B follows the general settings, which did not change.
    await open("Serie General");
    await sheet();
    assert.deepEqual(await look(), { bg: "black", fit: "Ajustar a pantalla", own: false });
    await close();

    // A again: its settings came back from the stored metadata.
    const mangaId = await open("Serie Propia");
    await sheet();
    assert.deepEqual(await look(), { bg: "white", fit: "Ajustar al ancho", own: true });
    // Switching it off returns to the general values and drops the stored overrides.
    await page.locator("#reader-sheet .own-settings input").uncheck();
    assert.deepEqual(await look(), { bg: "black", fit: "Ajustar a pantalla", own: false });
    await close();
    const details = (await request(base, "manga", { manga: mangaId })).data;
    const stored = JSON.parse(details.meta["yomu.lector"]);
    assert.equal(stored.ajustes, undefined, "sin ajustes propios guardados: " + details.meta["yomu.lector"]);

    // Skip filtered chapters: with "Sin leer" on and chapter 2 read, the next chapter after 1 is 3.
    const general = await open("Serie General");
    await close();
    const list = (await request(base, "manga", { manga: general })).data.chapters.slice().sort((a, b) => a.sourceOrder - b.sourceOrder);
    assert.equal(list.length, 3);
    const post = (route, json) => request(base, route, {}, { method: "POST", json });
    assert.equal((await post("chapters", { ids: [list[1].id], read: true })).status, 200);
    assert.equal((await post("manga-meta", { manga: general, key: "yomu.capitulos", value: JSON.stringify({ filter: "unread" }) })).status, 200);
    await open("Serie General");
    await page.waitForFunction(() => /01/.test(document.querySelector("#reader-chapter").textContent));
    await page.keyboard.press("]");
    await page.waitForFunction(() => /0[23]/.test(document.querySelector("#reader-chapter").textContent));
    assert.match(await page.locator("#reader-chapter").textContent(), /03/, "debía saltar el capítulo 2, filtrado por leído");
    await close();

    // Tap layouts (reading order, before mirroring): previous -1, menu 0, next 1.
    const zones = await page.evaluate(async () => {
      const { tapZone } = await import("./reader.js");
      const at = (layout) => [[.1, .5], [.5, .5], [.9, .5], [.5, .1], [.5, .9], [.1, .9]].map(([x, y]) => tapZone(layout, x, y));
      return { sides: at("sides"), l: at("l"), kindle: at("kindle"), edge: at("edge") };
    });
    assert.deepEqual(zones, {
      sides: [-1, 0, 1, 0, 0, -1],
      l: [-1, 0, 1, -1, 1, 1],
      kindle: [-1, 1, 1, 0, 1, -1],
      edge: [1, 0, 1, 0, -1, 1],
    });

    assert.deepEqual(errors, []);
    console.log("PASS: ajustes propios por título, independencia entre títulos, persistencia, vuelta a los generales, salto de capítulos filtrados y distribuciones de zonas.");
  } finally {
    await browser?.close();
    await backend.stop();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
