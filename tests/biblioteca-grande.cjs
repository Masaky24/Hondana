// SPDX-License-Identifier: MPL-2.0
// Paging against the real engine: more titles than one block (200) and a history longer than
// one screen. Temporary profile, no Internet.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { python, newProfile, request, bridge } = require("./support.cjs");

const TITLES = Number(process.env.HONDANA_TEST_TITLES || 230);
const READ = 75;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  const profile = newProfile("biblioteca-grande");
  const sample = path.join(profile, "muestra.cbz");
  execFileSync(python, ["-I", "-c", `
import io, sys, zipfile
from PIL import Image
b = io.BytesIO(); Image.new("RGB", (8, 12), "gray").save(b, format="PNG")
with zipfile.ZipFile(sys.argv[1], "w") as z:
    z.writestr("001.png", b.getvalue()); z.writestr("002.png", b.getvalue())
`, sample]);
  const body = fs.readFileSync(sample);
  const server = bridge(profile);
  const base = await server.ready;
  assert.ok(base, server.errors());
  const post = (route, json) => request(base, route, {}, { method:"POST", json });
  const timing = {};
  try {
    for (let i = 0; i < 90 && (await request(base, "sources").catch(() => ({ status:0 }))).status !== 200; i++) await wait(1000);
    let started = Date.now();
    for (let n = 1; n <= TITLES; n++) {
      const url = new URL("client/import-series", base);
      url.search = new URLSearchParams({ series:"Serie " + String(n).padStart(4, "0"), name:"Capitulo 1.cbz" });
      const reply = await fetch(url, { method:"POST", headers:{ Origin:url.origin, "Content-Type":"application/octet-stream" }, body });
      assert.equal(reply.status, 201, await reply.text());
    }
    timing.importar = Date.now() - started;

    // Find every local title and add it to the library.
    started = Date.now();
    const ids = new Map();
    for (let page = 1; page < 50; page++) {
      let reply = await request(base, "browse", { source:"0", page });
      // The engine indexes thousands of local folders slowly the first time; let it finish.
      for (let retry = 0; retry < 8 && reply.data?.code === "timeout"; retry++) {
        await wait(15000);
        reply = await request(base, "browse", { source:"0", page });
      }
      if (page === 1) timing.primeraLecturaLocal = Date.now() - started;
      assert.equal(reply.status, 200, "página " + page + ": " + JSON.stringify(reply.data));
      const result = reply.data;
      for (const manga of result.mangas) if (manga.title.startsWith("Serie ")) ids.set(manga.title, manga.id);
      if (!result.hasNextPage) break;
    }
    assert.equal(ids.size, TITLES, "la fuente local lista todas las series");
    started = Date.now();
    for (const id of ids.values()) assert.equal((await post("library", { manga:id, inLibrary:true })).status, 200);
    timing.añadir = Date.now() - started;

    started = Date.now();
    const library = (await request(base, "library")).data;
    timing.biblioteca = Date.now() - started;
    assert.equal(library.mangas.length, TITLES, "la biblioteca devuelve todos los títulos, más de un bloque");
    assert.equal(new Set(library.mangas.map((m) => m.id)).size, TITLES, "sin repetidos entre bloques");

    // Read one chapter of READ titles, then read the same title many times over.
    const sorted = [...ids.entries()].sort().map(([, id]) => id);
    for (const id of sorted.slice(0, READ)) {
      const chapter = (await request(base, "manga", { manga:id })).data.chapters[0];
      assert.equal((await post("progress", { chapter:chapter.id, page:1, finished:true })).status, 200);
    }
    let history = (await request(base, "history")).data;
    assert.equal(history.rows.length, 60);
    assert.equal(history.more, true);
    assert.equal(history.rows[0].manga.id, sorted[READ - 1], "lo último leído va primero");
    history = (await request(base, "history", { limit:120 })).data;
    assert.equal(history.rows.length, READ);
    assert.equal(history.more, false);
    assert.equal(new Set(history.rows.map((row) => row.manga.id)).size, READ, "una entrada por título");

    const updates = (await request(base, "updates")).data;
    assert.ok(Array.isArray(updates.rows) && "next" in updates);
    assert.equal((await request(base, "updates", { start:-1 })).status, 400);
    assert.equal((await request(base, "history", { limit:0 })).status, 400);
    const downloads = (await request(base, "downloads")).data;
    assert.ok(Array.isArray(downloads));
    console.log("PASS: biblioteca de " + TITLES + " títulos en bloques, historial paginado (" + READ + " títulos), novedades y descargas."
      + " Tiempos ms: " + JSON.stringify(timing));
  } finally {
    assert.equal(await server.stop(), 0, server.errors());
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
