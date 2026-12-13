// SPDX-License-Identifier: MPL-2.0
// Remote regression for the v0.2 bridge: extension catalog, remote search, authorized
// reading (Pepper&Carrot, CC BY), download, restart, offline reading and queue recovery.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const { newProfile, request, bridge } = require("./support.cjs");

const post = (base, route, json) => request(base, route, {}, { method:"POST", json });

async function search(base, source, q) {
  return request(base, "search", { source:source.id, q });
}

async function install(base, catalog, matches) {
  const extension = catalog.find(matches);
  if (!extension) return [];
  const result = await post(base, "extension", { package:extension.pkgName, action:"install" });
  assert.deepEqual(result.data, { installed:true });
  const { data } = await request(base, "sources");
  return data.filter((row) => row.name.toLowerCase().includes(extension.name.toLowerCase().split(" by ")[0]));
}

async function chapters(base, manga) {
  const result = await request(base, "manga", { manga });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  return result.data.chapters;
}

async function read(base, chapter) {
  const result = await request(base, "pages", { chapter });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.ok(result.data.pages.length);
  const hashes = [];
  for (const page of result.data.pages) {
    const reply = await fetch(new URL(page, base), { signal:AbortSignal.timeout(24000) });
    assert.equal(reply.status, 200);
    assert.match(reply.headers.get("content-type"), /^image\//);
    hashes.push(createHash("sha256").update(Buffer.from(await reply.arrayBuffer())).digest("hex"));
  }
  return hashes;
}

const isDownloaded = async (base, id) => (await request(base, "downloads")).data.some((row) => row.id === id);

async function download(base, id, enqueue = true) {
  if (enqueue) assert.equal((await post(base, "download", { ids:[id] })).status, 200);
  const until = Date.now() + 90000;
  while (Date.now() < until) {
    if (await isDownloaded(base, id)) return;
    const { data } = await request(base, "queue");
    const item = data.queue.find((row) => row.chapter.id === id);
    assert.ok(!item || item.state !== "ERROR", "La descarga terminó con error");
    if (!item && !data.running) await post(base, "queue", { action:"start" });
    await delay(1500);
  }
  assert.fail("La descarga no terminó a tiempo");
}

async function verifyPublisherSearch(base, catalog) {
  if (!catalog.some((row) => /manga.?plus/i.test(row.pkgName))) return { available:false };
  try {
    const sources = await install(base, catalog, (row) => /manga.?plus/i.test(row.pkgName));
    const source = sources.find((item) => /\(EN\)/i.test(item.name)) || sources[0];
    assert.ok(source);
    const browse = await request(base, "browse", { source:source.id, page:1 });
    assert.equal(browse.status, 200);
    assert.ok(browse.data.mangas.length > 0);
    const found = await search(base, source, "ONE PIECE");
    const work = found.data.mangas?.find((manga) => /^one piece$/i.test(manga.title));
    if (!work) return { source:source.name, status:found.status, count:found.data.mangas?.length, reason:found.data?.code };
    const list = await chapters(base, work.id);
    const first = list.find((chapter) => /^(?:#|Ch\.?\s*)0*1(?:\D|$)/i.test(chapter.name));
    if (!first) return { source:source.name, title:work.title, chapters:list.length, publicFirstChapter:false };
    const images = await read(base, first.id);
    return { source:source.name, title:work.title, chapters:list.length, catalogCount:browse.data.mangas.length,
      publicFirstChapter:true, pagesRead:images.length };
  } catch (error) {
    return { error:error.message };
  }
}

async function run() {
  const profile = newProfile("regresion-remota");
  let current = bridge(profile);
  const evidence = {};
  try {
    let base = await current.ready;
    const extensions = await post(base, "extensions");
    assert.equal(extensions.status, 200);
    const catalog = extensions.data;
    evidence.publisher = await verifyPublisherSearch(base, catalog);
    const mangaDex = await install(base, catalog, (row) => /^mangadex$/i.test(row.name));
    const english = mangaDex.find((item) => /\(EN\)/i.test(item.name));
    assert.ok(english);
    const positive = await search(base, english, "Pepper");
    assert.equal(positive.status, 200);
    assert.ok(positive.data.mangas.some((manga) => /pepper/i.test(manga.title)), "La búsqueda remota devuelve títulos");
    const empty = await search(base, english, "yomumihoninexistente739821");
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.data.mangas, []);
    evidence.metadataSearch = { source:english.name, results:positive.data.mangas.length };

    const pepper = await install(base, catalog, (row) => /pepper.*carrot/i.test(row.name));
    assert.ok(pepper[0]);
    const source = pepper[0];
    const unsupported = await search(base, source, "Pepper&Carrot");
    assert.equal(unsupported.status, 501);
    assert.equal(unsupported.data.code, "search_unsupported");
    const browse = await request(base, "browse", { source:source.id, page:1 });
    const work = browse.data.mangas.find((row) => /pepper.*carrot/i.test(row.title));
    const list = await chapters(base, work.id);
    const first = list.find((row) => /potion of flight/i.test(row.name));
    assert.ok(first);
    const pages = await read(base, first.id);
    assert.equal(pages.length, 6);
    await download(base, first.id);
    const another = list.find((row) => row.id !== first.id);
    assert.equal((await post(base, "download", { ids:[another.id] })).status, 200);
    evidence.queuedAtClose = (await request(base, "queue")).data.queue.length;
    assert.equal(await current.stop(), 0);
    assert.match(fs.readFileSync(path.join(profile, "inicio-motor.log"), "utf8"), /Javalin has stopped/);

    current = bridge(profile, { offline:true });
    base = await current.ready;
    assert.deepEqual(await read(base, first.id), pages);
    assert.ok(await isDownloaded(base, first.id));
    const control = list.find((row) => row.id !== first.id && row.id !== another.id);
    const missing = await request(base, "pages", { chapter:control.id });
    assert.ok(missing.status >= 500, "Un capítulo remoto nuevo falla con el proxy inaccesible");
    evidence.offline = { pages:pages.length, controlStatus:missing.status, controlCode:missing.data.code };
    assert.equal(await current.stop(), 0);

    current = bridge(profile);
    base = await current.ready;
    await download(base, another.id, !(await request(base, "queue")).data.queue.some((row) => row.chapter.id === another.id)
      && !(await isDownloaded(base, another.id)));
    evidence.recovered = true;
    console.log(JSON.stringify(evidence));
    console.log("PASS: catálogo, búsqueda remota, búsqueda vacía y no compatible, lectura autorizada, descarga, reinicio, lectura offline y recuperación.");
  } finally { assert.equal(await current.stop(), 0, current.errors()); }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
