// SPDX-License-Identifier: MPL-2.0
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const net = require("node:net");
const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const { performance } = require("node:perf_hooks");
const { setTimeout: delay } = require("node:timers/promises");
const { chromium } = require("playwright-core");

const { app: final } = require("./support.cjs");
const scratch = path.resolve(process.env.HONDANA_TEST_SCRATCH || path.join(__dirname, "..", "..", "pruebas"));
fs.mkdirSync(scratch, { recursive: true });
const folder = fs.mkdtempSync(path.join(scratch, "ventana-"));
const profile = path.join(folder, "perfil");
const python = path.join(final, "python", "python.exe");
fs.mkdirSync(profile);
fs.writeFileSync(path.join(profile, "server.conf"), "server.kcefEnabled = false\n");
const pwsh = (command) => execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command],
  { encoding: "utf8", windowsHide: true, timeout: 12000 }).trim();

async function availablePort() {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  server.close();
  await once(server, "close");
  return port;
}

function processTree(pid) {
  const cmd = [
    "$all=Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name",
    "$own=@(" + pid + ")",
    "do {$prev=$own.Count;$own=@($own+@($all|Where-Object {$_.ParentProcessId -in $own}|ForEach-Object {$_.ProcessId})|Sort-Object -Unique)} while ($own.Count -gt $prev)",
    "$rows=@(Get-Process -Id $own -ErrorAction SilentlyContinue|Select-Object Id,ProcessName,WorkingSet64,PrivateMemorySize64,CPU)",
    "ConvertTo-Json -InputObject $rows -Compress",
  ].join("; ");
  return JSON.parse(pwsh(cmd));
}

function total(rows, key) {
  return rows.reduce((sum, row) => sum + Number(row[key] ?? 0), 0);
}

function snapshot(pid) {
  return { rows: processTree(pid), time: performance.now() };
}

function summarize(before, after) {
  const interval = (after.time - before.time) / 1000;
  const beforeById = new Map(before.rows.map((row) => [row.Id, row.CPU]));
  const cpu = after.rows.reduce((sum, row) => sum + Math.max(0, row.CPU - (beforeById.get(row.Id) ?? 0)), 0);
  const processGroups = {};
  for (const { ProcessName } of after.rows) {
    if (processGroups[ProcessName]) continue;
    const group = after.rows.filter((row) => row.ProcessName === ProcessName);
    processGroups[ProcessName] = { count:group.length, wsMiB:total(group, "WorkingSet64") / 1048576,
      privateMiB:total(group, "PrivateMemorySize64") / 1048576 };
  }
  return { interval, cpuPercentageOfOneLogicalCore: 100 * cpu / interval,
    wsMiB:total(after.rows, "WorkingSet64") / 1048576, privateMiB:total(after.rows, "PrivateMemorySize64") / 1048576,
    processGroups };
}

async function discover(port, native) {
  const until = performance.now() + 35000;
  while (performance.now() < until && native.exitCode == null) {
    try {
      const response = await fetch("http://127.0.0.1:" + port + "/json/version", { signal: AbortSignal.timeout(600) });
      if (response.ok) return await response.json();
    } catch {}
    await delay(220);
  }
  throw new Error("WebView2 no ofreció la sesión CDP de prueba.");
}

async function run() {
  const port = await availablePort();
  const start = performance.now();
  const native = spawn(path.join(final, "Hondana.exe"), [], {
    cwd: final, stdio:"ignore",
    env: { ...process.env, HONDANA_DATA_DIR: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-address=127.0.0.1 --remote-debugging-port=" + port },
  });
  const closed = once(native, "exit");
  const evidence = { folder };
  let browser;
  let owned = [];
  try {
    const version = await discover(port, native);
    evidence.webView = version.Browser;
    browser = await chromium.connectOverCDP("http://127.0.0.1:" + port);
    const context = browser.contexts()[0];
    const page = context.pages()[0] ?? await context.waitForEvent("page");
    page.setDefaultTimeout(12000);
    await page.locator('#engine-dot[data-state="ok"]').waitFor();
    evidence.startupConnectedSeconds = (performance.now() - start) / 1000;
    await page.evaluate(() => { location.hash = "#/fuente/0"; });
    await page.locator(".card").first().waitFor();
    evidence.localCatalogSeconds = (performance.now() - start) / 1000;
    evidence.pageErrors = [];
    page.on("pageerror", (error) => evidence.pageErrors.push(error.message));
    await delay(3600);
    const idleStart = snapshot(native.pid);
    await delay(4600);
    const idleEnd = snapshot(native.pid);
    evidence.idle = summarize(idleStart, idleEnd);

    const readingStart = performance.now();
    await page.locator(".card").first().click();
    await page.locator(".fab").click();
    await page.waitForFunction(() => [...document.querySelectorAll("#reader-stage img")].some((image) => image.naturalWidth > 0));
    evidence.openFirstPageSeconds = (performance.now() - readingStart) / 1000;
    await page.locator("#reader-settings-btn").click({ force:true });
    await page.locator("#reader-sheet .chip", { hasText:"Webtoon" }).click();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => [...document.querySelectorAll(".strip-frame img")].some((image) => image.naturalWidth > 0));
    await page.screenshot({ path: path.join(folder, "lectura-webview2.png") });
    const startRead = snapshot(native.pid);
    evidence.frames = await page.locator("#reader-stage").evaluate(async (canvas) => {
      const intervals = [];
      const start = performance.now();
      let last = start;
      await new Promise((resolve) => {
        const tick = (time) => {
          intervals.push(time - last);
          last = time;
          canvas.scrollTop = (time - start) / 5000 * (canvas.scrollHeight - canvas.clientHeight);
          if (time - start < 5000) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      });
      intervals.sort((a, b) => a - b);
      return { samples:intervals.length, medianMs:intervals[Math.floor(intervals.length / 2)],
        p95Ms:intervals[Math.floor(intervals.length * 0.95)], over50ms:intervals.filter((value) => value > 50).length };
    });
    const endRead = snapshot(native.pid);
    evidence.reading = summarize(startRead, endRead);
    owned = endRead.rows.map((row) => row.Id);
    evidence.http = await page.evaluate(async () => {
      const names = [
        ["browsePageZero","client/browse?source=0&page=0"],
        ["blankSearch","client/search?source=0"],
        ["invalidImageKey","client/image?key=invalid"],
        ["unknownManga","client/manga?manga=2147483647"],
      ];
      const results = {};
      for (const [key, url] of names) {
        const response = await fetch(url);
        results[key] = { status: response.status, message: (await response.json()).error };
      }
      return results;
    });
    const fixture = path.join(folder, "Auditoria.cbz");
    execFileSync(python, ["-X","utf8","-B","-c", "from zipfile import ZipFile;import sys;from pathlib import Path;z=ZipFile(sys.argv[1],'w');p=Path(sys.argv[2]);z.write(p,p.name);z.close()", fixture, path.join(final,"desktop","demo","001.png")], { windowsHide:true });
    const bad = path.join(folder, "Contenido invalido.cbz");
    execFileSync(python, ["-X","utf8","-B","-c", "from zipfile import ZipFile;import sys;z=ZipFile(sys.argv[1],'w');z.writestr('fake.png',b'texto sin imagen');z.close()", bad], { windowsHide:true });
    await page.keyboard.press("Escape"); // close the reader
    const fileInput = page.locator('input[type="file"]');
    async function upload(file) {
      // A successful import opens the local source, so return to Explore each time.
      await page.evaluate(() => { location.hash = "#/explorar"; });
      await fileInput.waitFor({ state:"attached" });
      const response = page.waitForResponse((reply) => reply.url().includes("/client/import?"));
      await fileInput.setInputFiles(file);
      const finished = await response;
      return { status:finished.status(), body:await finished.json() };
    }
    evidence.upload = await upload(fixture);
    evidence.duplicate = await upload(fixture);
    evidence.invalidPixelsUpload = await upload(bad);
    assert.equal(evidence.upload.status, 201);
    assert.equal(evidence.duplicate.status, 409);
    assert.equal(evidence.invalidPixelsUpload.status, 400);
    evidence.sidebarFits = await page.locator(".rail").evaluate((element) => element.scrollWidth === element.clientWidth);
    assert.equal(evidence.sidebarFits, true);
  } catch (error) {
    evidence.error = error.stack;
    process.exitCode = 1;
  } finally {
    const closing = performance.now();
    if (native.exitCode == null && native.pid) {
      if (!owned.length) owned = processTree(native.pid).map((row) => row.Id);
      evidence.closeSent = pwsh("(Get-Process -Id " + native.pid + ").CloseMainWindow()");
      const exit = await Promise.race([closed, delay(50000, null, {ref:false})]);
      evidence.exit = exit ?? "timeout";
      evidence.ownedProcessesRemaining = JSON.parse(pwsh("ConvertTo-Json -InputObject @(Get-Process -Id " +
        owned.join(",") + " -ErrorAction SilentlyContinue | Select-Object Id,ProcessName) -Compress") || "[]");
    } else evidence.exit = native.exitCode;
    evidence.closeSeconds = (performance.now() - closing) / 1000;
    const log = path.join(profile,"inicio-motor.log");
    evidence.javalinStopped = fs.existsSync(log) && fs.readFileSync(log,"utf8").includes("Javalin has stopped");
    if (!evidence.javalinStopped || !Array.isArray(evidence.exit) || evidence.exit[0] !== 0) process.exitCode = 1;
    fs.writeFileSync(path.join(folder,"mediciones.json"), JSON.stringify(evidence, null, 2));
    console.log(JSON.stringify(evidence, null, 2));
    if (browser?.isConnected()) await browser.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
