const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const { createInterface } = require("node:readline");
const { chromium } = require("playwright-core");

const appDir = path.resolve(process.env.YOMU_TEST_PACKAGE || path.join(__dirname, "..", "..", "..", "Final"));
const bundle = path.join(appDir, "runtime", "suwayomi");
const python = path.join(appDir, "python", "python.exe");
const scratch = path.resolve(process.env.YOMU_TEST_SCRATCH || path.join(__dirname, "..", "..", "pruebas"));
fs.mkdirSync(scratch, { recursive: true });
const profile = fs.mkdtempSync(path.join(scratch, "modos-lector-"));
const chapterPath = path.join(profile, "local", "Prueba de lectura", "Capitulo 01");
fs.mkdirSync(chapterPath, { recursive: true });
fs.writeFileSync(path.join(profile, "server.conf"), "server.kcefEnabled = false\n");
execFileSync(python, ["-X", "utf8", "-c", [
  "import pathlib, struct, sys, zlib",
  "def chunk(kind, data):",
  "    return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))",
  "for index, (height, color) in enumerate([(3200, (106, 79, 166)), (2600, (55, 113, 105)), (400, (142, 79, 53))], 1):",
  "    w = 600",
  "    first = b'\0' + bytes((245, 233, 217)) * w",
  "    stripe = b'\0' + bytes(color) * w",
  "    raw = b''.join(first if row % 480 < 90 else stripe for row in range(height))",
  "    data = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, height, 8, 2, 0, 0, 0))",
  "    data += chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')",
  "    (pathlib.Path(sys.argv[1]) / f'{index:03}.png').write_bytes(data)",
].join("\n").replaceAll("\x00", "\\0").replace("\u0089PNG\r\n\u001a\n", "\\x89PNG\\r\\n\\x1a\\n"), chapterPath], { windowsHide: true });

async function run() {
  const backend = spawn(python, ["-X", "utf8", "-B", "-m", "desktop.server", "--bundle",
    bundle, "--data", profile], { cwd: appDir, windowsHide: true });
  backend.stderr.on("data", (data) => process.stderr.write(data));
  const closed = once(backend, "close");
  const lines = createInterface({ input: backend.stdout });
  let browser;
  try {
    const [base] = await Promise.race([once(lines, "line"), closed.then(() => [])]);
    assert.ok(base);
    browser = await chromium.launch({
      executablePath: process.env.YOMU_TEST_BROWSER,
      channel: process.env.YOMU_TEST_BROWSER ? undefined : "msedge",
      headless: true,
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 870 } });
    page.setDefaultTimeout(12000);
    const errors = [];
    const policyErrors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (/content security policy/i.test(message.text())) policyErrors.push(message.text());
    });
    await page.goto(base);
    await page.getByRole("list", { name: "Títulos de la fuente" }).getByRole("button", { name: "Prueba de lectura" }).click();
    await page.locator("#chapters button").first().click();
    const canvas = page.locator("#reader-canvas");
    const image = page.locator("#page");
    const mode = page.getByLabel("Modo", { exact: true });
    const fit = page.getByLabel("Ajuste", { exact: true });
    const next = page.locator("#next");
    const previous = page.locator("#previous");
    const waitPage = (index) => page.waitForFunction((value) =>
      document.querySelector("#counter").textContent === value + " / 3", index);
    const waitImage = () => page.waitForFunction(() => {
      const image = document.querySelector("#page");
      return !image.hidden && image.naturalWidth > 0;
    });
    const stats = () => canvas.evaluate((el) => ({
      width: el.clientWidth, height: el.clientHeight, scrollHeight: el.scrollHeight, scrollTop: el.scrollTop,
    }));

    await waitImage();
    await waitPage(1);
    const delayedUrl = await image.evaluate((element) => element.src);
    assert.equal(await mode.inputValue(), "comic");
    assert.equal(await fit.inputValue(), "width");
    const full = await image.boundingBox();
    assert.ok(full.width > (await stats()).width - 40, "La página larga usa el ancho disponible");
    assert.ok(full.height > 4 * (await stats()).height, "La página no se comprime por la altura");
    await page.getByRole("button", { name: "Acercar", exact: true }).click();
    assert.ok((await image.boundingBox()).width >= full.width * 1.24);
    await page.getByRole("button", { name: "Alejar", exact: true }).click();
    await page.getByRole("button", { name: "Alejar", exact: true }).click();
    assert.ok((await image.boundingBox()).width <= full.width * 0.76);
    await page.getByRole("button", { name: /Restablecer zoom, 75/ }).click();
    assert.ok(Math.abs((await image.boundingBox()).width - full.width) < 2);
    await fit.selectOption("page");
    assert.ok((await image.boundingBox()).height <= (await stats()).height, "Ajuste de página completa");
    await fit.selectOption("width");
    await canvas.press("ArrowRight");
    await waitPage(2);
    await waitImage();
    await canvas.press("ArrowLeft");
    await waitPage(1);
    await mode.selectOption("manga");
    assert.ok((await next.boundingBox()).x < (await previous.boundingBox()).x);
    await canvas.press("ArrowLeft");
    await waitPage(2);
    await waitImage();
    await canvas.press("ArrowRight");
    await waitPage(1);
    await next.click();
    await waitPage(2);
    let releaseEarlier;
    const held = new Promise((resolve) => { releaseEarlier = resolve; });
    await page.route((url) => url.href === delayedUrl, async (route) => {
      await held;
      await route.continue();
    }, { times: 1 });
    await mode.selectOption("webtoon");
    try {
      await page.waitForFunction(() => document.querySelectorAll(".webtoon-frame img")[1]?.naturalHeight > 0);
    } finally {
      releaseEarlier();
    }
    await page.waitForFunction(() => document.querySelector(".webtoon-frame img")?.naturalHeight === 3200);
    const geometry = await canvas.evaluate((el) => ({
      offset: el.querySelectorAll(".webtoon-frame")[1].offsetTop,
      top: el.scrollTop,
    }));
    assert.ok(Math.abs(geometry.offset - geometry.top) < 35, "Una imagen previa cambió la página visible");
    await waitPage(2);
    await waitPage(2);
    assert.equal(await fit.isVisible(), false);
    assert.equal(await page.locator(".webtoon-frame").count(), 3);
    await page.waitForFunction(() => {
      const frame = document.querySelectorAll(".webtoon-frame")[1];
      return frame.querySelector("img").naturalHeight > 0 &&
        Math.abs(frame.getBoundingClientRect().top - document.querySelector("#reader-canvas").getBoundingClientRect().top) < 35;
    });
    assert.ok(await page.locator(".webtoon-frame").nth(1).evaluate((el) => el.offsetWidth >= 800));
    await previous.click();
    await waitPage(1);
    await page.waitForFunction(() => document.querySelector(".webtoon-frame img").naturalHeight === 3200);
    await canvas.press("PageDown");
    const relativeOffset = () => canvas.evaluate((el) =>
      el.scrollTop / el.querySelector(".webtoon-frame").offsetHeight);
    const relative = await relativeOffset();
    assert.ok(relative > 0);
    await page.setViewportSize({ width: 1060, height: 760 });
    await page.waitForFunction(() => document.querySelector(".webtoon-frame").offsetWidth < 850);
    assert.ok(Math.abs(await relativeOffset() - relative) < 0.01, "Redimensionar conserva la posición relativa");
    assert.equal(await page.locator(".catalog").evaluate((el) => el.scrollWidth === el.clientWidth), true);
    await page.getByRole("button", { name: "Acercar", exact: true }).click();
    assert.ok(Math.abs(await relativeOffset() - relative) < 0.01, "Zoom mantiene el lugar de lectura");
    await page.getByRole("button", { name: /Restablecer zoom, 125/ }).click();
    await canvas.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await waitPage(3);
    await page.waitForFunction(() => document.querySelector(".webtoon-frame:last-child img").naturalHeight === 400);
    await waitPage(3);
    assert.equal(await next.isDisabled(), true);
    await mode.selectOption("comic");
    await waitPage(3);
    await waitImage();
    assert.ok((await next.boundingBox()).x > (await previous.boundingBox()).x);

    await previous.click();
    await previous.click();
    await waitPage(1);
    await waitImage();
    const firstPageUrl = await image.evaluate((el) => el.src);
    await page.route((url) => url.href === firstPageUrl, (route) => route.abort(), { times: 1 });
    await mode.selectOption("webtoon");
    await waitPage(1);
    await page.getByRole("button", { name: "Reintentar página 1", exact: true }).click();
    await page.waitForFunction(() => document.querySelector(".webtoon-frame img").naturalHeight === 3200);
    await page.screenshot({ path: path.join(profile, "webtoon.png") });
    await page.setViewportSize({ width: 610, height: 650 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.getByRole("button", { name: "Acercar", exact: true }).click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(errors, []);
    assert.deepEqual(policyErrors, []);
    console.log("PASS: apertura con Suwayomi, ajuste, zoom, teclas de Manga y Cómic, Webtoon, reintento de imagen y ventana estrecha.");
    console.log("Captura: " + path.join(profile, "webtoon.png"));
  } finally {
    if (browser) await browser.close();
    backend.stdin.end();
    const [code] = await closed;
    assert.equal(code, 0);
    assert.match(fs.readFileSync(path.join(profile, "inicio-motor.log"), "utf8"), /Javalin has stopped/);
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
