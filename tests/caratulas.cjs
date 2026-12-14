// SPDX-License-Identifier: MPL-2.0
// Measures how covers load from online sources: time and result of each cover through the bridge,
// one at a time and then in parallel, to tell the source's speed apart from the app's.
// HONDANA_TEST_EXTENSIONS=pkg1,pkg2 (Keiyoushi packages). Needs Internet. Uses a temporary profile.
const fs = require("node:fs");
const { newProfile, request, bridge } = require("./support.cjs");

const packages = (process.env.HONDANA_TEST_EXTENSIONS || "").split(",").filter(Boolean);
const timed = async (fn) => { const start = performance.now(); try { return { ...(await fn()), ms:Math.round(performance.now() - start) }; } catch (error) { return { error:error.message, ms:Math.round(performance.now() - start) }; } };

(async () => {
  const profile = newProfile("caratulas");
  const server = bridge(profile);
  const base = await server.ready;
  const report = { profile, sources:[] };
  try {
    for (let i = 0; i < 60; i++) {
      if ((await request(base, "sources").catch(() => ({ status:0 }))).status === 200) break;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    await request(base, "extensions", {}, { method:"POST", json:{} });
    for (const pkg of packages) {
      const install = await request(base, "extension", {}, { method:"POST", json:{ package:pkg, action:"install" } });
      if (install.status >= 300) { report.sources.push({ pkg, install:install.data }); continue; }
    }
    const sources = (await request(base, "sources")).data.sources || (await request(base, "sources")).data;
    for (const source of (Array.isArray(sources) ? sources : []).filter((s) => s.id !== "0")) {
      const entry = { name:source.name, id:source.id };
      const browse = await timed(async () => { const r = await request(base, "browse", { source:source.id, page:1, type:"popular" }); return { status:r.status, data:r.data }; });
      entry.browseMs = browse.ms;
      const mangas = browse.data?.mangas || [];
      entry.titles = mangas.slice(0, 4).map((m) => m.title);
      entry.count = mangas.length;
      const covers = mangas.filter((m) => m.cover).slice(0, 24);
      entry.withoutCover = mangas.length - mangas.filter((m) => m.cover).length;
      const fetchCover = (manga) => timed(async () => {
        const reply = await fetch(new URL(manga.cover, base), { signal:AbortSignal.timeout(60000) });
        const body = Buffer.from(await reply.arrayBuffer());
        return { status:reply.status, type:reply.headers.get("content-type"), bytes:body.length, text:reply.ok ? undefined : body.toString("utf8").slice(0, 120) };
      });
      // Cold, one at a time: what the engine + source cost per cover.
      const serial = [];
      for (const manga of covers.slice(0, 12)) serial.push({ title:manga.title.slice(0, 30), ...(await fetchCover(manga)) });
      entry.serial = serial;
      // Cold, all together (as the app asks): the remaining covers in parallel.
      const start = performance.now();
      const parallel = await Promise.all(covers.slice(12).map(fetchCover));
      entry.parallelTotalMs = Math.round(performance.now() - start);
      entry.parallel = parallel.map((r) => [r.status || r.error, r.ms]);
      // Warm: the same covers again (bridge/engine cache).
      entry.warm = [];
      for (let round = 0; round < 4; round++) entry.warm.push((await Promise.all(covers.slice(0, 8).map(fetchCover))).map((r) => [r.status || r.error, r.ms]));
      report.sources.push(entry);
    }
  } finally {
    report.stop = await server.stop();
    report.errors = server.errors().slice(-600);
    fs.writeFileSync(process.env.HONDANA_TEST_REPORT || "caratulas.json", JSON.stringify(report, null, 1));
    console.log("REPORTE ESCRITO");
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
