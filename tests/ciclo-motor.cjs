// SPDX-License-Identifier: MPL-2.0
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const { execFileSync } = require("node:child_process");
const { once } = require("node:events");
const { performance } = require("node:perf_hooks");
const { setTimeout: delay } = require("node:timers/promises");
const { createHash } = require("node:crypto");
const { app, motor, python, newProfile, request, bridge } = require("./support.cjs");

function javaChild(pid) {
  const query = "(Get-CimInstance Win32_Process -Filter 'ParentProcessId=" + pid
    + "' | Where-Object Name -eq 'java.exe') | Select-Object ProcessId,ExecutablePath | ConvertTo-Json -Compress";
  const raw = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", query],
    { encoding:"utf8", windowsHide:true }).trim();
  if (!raw) return null;
  const child = JSON.parse(raw);
  assert.equal(path.resolve(child.ExecutablePath).toLowerCase(), path.join(motor, "jre", "bin", "java.exe").toLowerCase());
  return child.ProcessId;
}

async function importAndRead(base, profile) {
  const demo = path.join(app, "desktop", "demo");
  const valid = path.join(profile, "Orden.cbz");
  const fake = path.join(profile, "Invalido.cbz");
  const run = (code, file) => execFileSync(python, ["-B", "-c", code, file, demo], { windowsHide:true });
  run("from zipfile import ZipFile; from pathlib import Path; import sys; z=ZipFile(sys.argv[1],'w'); z.write(Path(sys.argv[2])/'002.png','002.png'); z.write(Path(sys.argv[2])/'001.png','001.png'); z.close()", valid);
  run("from zipfile import ZipFile; import sys; z=ZipFile(sys.argv[1],'w'); z.writestr('fake.png',b'texto'); z.close()", fake);
  const post = (file) => request(base, "import", { name:path.basename(file) }, { method:"POST", body:fs.readFileSync(file) });
  assert.equal((await post(fake)).status, 400);
  assert.equal(fs.existsSync(path.join(profile, "local", "Invalido")), false);
  assert.equal((await post(valid)).status, 201);
  assert.equal((await post(valid)).status, 409);
  const search = await request(base, "search", { source:0, q:"Orden" });
  const title = search.data.mangas.find((item) => item.title === "Orden");
  const manga = await request(base, "manga", { manga:title.id });
  const chapter = manga.data.chapters[0].id;
  const hashes = await pages(base, chapter);
  const expected = ["001.png", "002.png"].map((name) => sha(fs.readFileSync(path.join(demo, name))));
  assert.deepEqual(hashes, expected, "Las páginas se leen en orden de nombre");
  return { chapter, hashes };
}

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function pages(base, id) {
  const manifest = await request(base, "pages", { chapter:id });
  assert.equal(manifest.status, 200);
  const result = [];
  for (const page of manifest.data.pages) {
    const response = await fetch(new URL(page, base));
    assert.equal(response.status, 200);
    result.push(sha(Buffer.from(await response.arrayBuffer())));
  }
  return result;
}

async function pendingUpload(base) {
  const url = new URL("client/import?name=Interrumpido.cbz", base);
  const socket = net.createConnection(Number(url.port), "127.0.0.1");
  socket.on("error", () => {});
  await once(socket, "connect");
  socket.write("POST " + url.pathname + url.search + " HTTP/1.1\r\nHost: " + url.host
    + "\r\nOrigin: " + url.origin + "\r\nContent-Type: application/octet-stream\r\nContent-Length: 1048576\r\n\r\nabc");
  return socket;
}

async function run() {
  const badProfile = newProfile("arranque-fallido");
  const failed = bridge(badProfile, { bundle:path.join(badProfile, "motor-inexistente") });
  assert.equal(await failed.ready, undefined);
  assert.equal((await failed.exited)[0], 1);
  assert.match(failed.errors(), /Falta el paquete x64/);

  const early = bridge(newProfile("cierre-arranque"));
  await delay(120);
  assert.equal(await early.stop(), 0);

  const profile = newProfile("ciclo");
  let current = bridge(profile);
  try {
    let base = await current.ready;
    assert.ok(base);
    const data = await importAndRead(base, profile);
    const java = javaChild(current.child.pid);
    assert.ok(java);
    const socket = await pendingUpload(base);
    try {
      await delay(300);
      const time = performance.now();
      assert.equal(await current.stop(), 0);
      assert.ok(performance.now() - time < 10000, "Cierre acotado de una solicitud activa");
    } finally { socket.destroy(); }
    assert.throws(() => process.kill(java, 0), { code:"ESRCH" });
    await assert.rejects(fetch(base, { signal:AbortSignal.timeout(3000) }));
    assert.equal(fs.existsSync(path.join(profile, "local", "Interrumpido")), false);
    assert.match(fs.readFileSync(path.join(profile, "inicio-motor.log"), "utf8"), /Javalin has stopped/);

    current = bridge(profile);
    base = await current.ready;
    assert.deepEqual(await pages(base, data.chapter), data.hashes);
    const ownJava = javaChild(current.child.pid);
    assert.ok(ownJava);
    process.kill(ownJava);
    await delay(700);
    const stopped = await request(base, "sources");
    assert.equal(stopped.status, 503);
    assert.equal(stopped.data.code, "engine_unavailable");
    assert.equal(await current.stop(), 0);

    current = bridge(profile);
    base = await current.ready;
    assert.deepEqual(await pages(base, data.chapter), data.hashes);
    console.log("PASS: CBZ válido/inválido/duplicado y orden, arranque fallido, cierre durante arranque y subida, caída del Java propio, puertos y recuperación.");
  } finally { assert.equal(await current.stop(), 0); }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
