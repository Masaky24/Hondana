// SPDX-License-Identifier: MPL-2.0
// Imports a real folder of chapter archives as one local series and checks what Suwayomi sees.
// Needs HONDANA_TEST_SERIES=<folder with .cbz files>. The folder is only read.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { newProfile, request, bridge } = require("./support.cjs");

const folder = process.env.HONDANA_TEST_SERIES;
if (!folder || !fs.existsSync(folder)) { console.log("SKIP: define HONDANA_TEST_SERIES"); process.exit(0); }

async function ok(promise, what) {
  const reply = await promise;
  assert.ok(reply.status < 300, what + ": " + reply.status + " " + JSON.stringify(reply.data));
  return reply.data;
}

(async () => {
  const series = path.basename(folder);
  const files = fs.readdirSync(folder).filter((name) => /\.(cbz|zip)$/i.test(name))
    .sort((a, b) => a.localeCompare(b, "es", { numeric:true }));
  const profile = newProfile("serie");
  const server = bridge(profile);
  const base = await server.ready;
  assert.ok(base, server.errors());
  const evidence = { profile, files:files.length };
  try {
    const send = (name) => {
      const url = new URL("client/import-series", base);
      url.search = new URLSearchParams({ series, name });
      return fetch(url, { method:"POST", headers:{ Origin:url.origin, "Content-Type":"application/octet-stream" },
        body:fs.readFileSync(path.join(folder, name)), signal:AbortSignal.timeout(300000) })
        .then(async (reply) => ({ status:reply.status, data:await reply.json() }));
    };
    let started = Date.now(), bytes = 0;
    const names = new Set();
    for (const name of files) {
      const result = await ok(send(name), name);
      assert.equal(result.skipped, false, name);
      names.add(result.chapter);
      bytes += fs.statSync(path.join(folder, name)).size;
    }
    evidence.importSeconds = Math.round((Date.now() - started) / 1000);
    evidence.mbPerSecond = Math.round(bytes / 1048576 / evidence.importSeconds);
    assert.equal(names.size, files.length, "cada archivo debe ser un capítulo distinto");
    // Repeating the import skips what is there.
    for (const name of files.slice(0, 3)) assert.equal((await ok(send(name), "repetir " + name)).skipped, true);

    // Suwayomi sees one title with every chapter.
    started = Date.now();
    const found = await ok(request(base, "search", { source:"0", q:series, page:1 }), "buscar en Local");
    const matches = found.mangas.filter((manga) => manga.title === series);
    assert.equal(matches.length, 1, "una sola serie: " + JSON.stringify(found.mangas.map((m) => m.title)));
    const details = await ok(request(base, "manga", { manga:matches[0].id }), "abrir la serie");
    evidence.openSeconds = Math.round((Date.now() - started) / 100) / 10;
    evidence.chapters = details.chapters.length;
    assert.equal(details.chapters.length, files.length);
    const ordered = details.chapters.slice().sort((a, b) => a.sourceOrder - b.sourceOrder);
    evidence.first = ordered.slice(0, 3).map((c) => [c.name, c.number]);
    evidence.last = ordered.slice(-3).map((c) => [c.name, c.number]);
    evidence.unnumbered = details.chapters.filter((c) => !(c.number > 0)).map((c) => c.name);
    evidence.cover = Boolean(details.cover);
    evidence.description = (details.description || "").slice(0, 80);
    evidence.warning = details.warning || null;

    // A long chapter opens and its pages are served.
    const longest = ordered.find((c) => /222/.test(c.name)) || ordered[ordered.length - 1];
    started = Date.now();
    const pages = await ok(request(base, "pages", { chapter:longest.id }), "páginas de " + longest.name);
    evidence.pages = { chapter:longest.name, count:pages.pages.length, seconds:Math.round((Date.now() - started) / 100) / 10 };
    const first = await fetch(new URL(pages.pages[0], base));
    assert.equal(first.status, 200);
    assert.match(first.headers.get("content-type") || "", /^image\//);
    console.log(JSON.stringify(evidence));
    console.log("PASS: serie local importada como un solo título");
  } finally {
    assert.equal(await server.stop(), 0, server.errors());
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
