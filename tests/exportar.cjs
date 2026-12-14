// SPDX-License-Identifier: MPL-2.0
// Export and custom covers against the real engine, with a temporary profile and no Internet.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { python, newProfile, request, bridge } = require("./support.cjs");

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  const profile = newProfile("exportar");
  const work = path.join(profile, "fuera");
  const target = path.join(work, "destino");
  fs.mkdirSync(target, { recursive:true });
  // Two small chapters and a cover image, made with the bundled Pillow.
  execFileSync(python, ["-I", "-c", `
import io, sys, zipfile
from PIL import Image
def img(color, kind="PNG", size=(40, 60)):
    b = io.BytesIO(); Image.new("RGB", size, color).save(b, format=kind); return b.getvalue()
for n in (1, 2):
    with zipfile.ZipFile(sys.argv[1] + f"/Capitulo {n}_abc12{n}.cbz", "w") as z:
        z.writestr("001.jpg", img("red", "WEBP")); z.writestr("002.png", img("blue"))
open(sys.argv[1] + "/portada.jpg", "wb").write(img("green", "JPEG", (200, 300)))
`, work]);
  const server = bridge(profile);
  const base = await server.ready;
  assert.ok(base, server.errors());
  const raw = (route, params, body) => {
    const url = new URL("client/" + route, base);
    url.search = new URLSearchParams(params);
    return fetch(url, { method:"POST", headers:{ Origin:url.origin, "Content-Type":"application/octet-stream" }, body })
      .then(async (reply) => ({ status:reply.status, data:await reply.json() }));
  };
  try {
    for (let i = 0; i < 90 && (await request(base, "sources").catch(() => ({ status:0 }))).status !== 200; i++) await wait(1000);
    for (const n of [1, 2]) {
      const name = `Capitulo ${n}_abc12${n}.cbz`;
      const reply = await raw("import-series", { series:"Serie Exportable", name }, fs.readFileSync(path.join(work, name)));
      assert.equal(reply.status, 201, JSON.stringify(reply.data));
    }
    const found = (await request(base, "search", { source:"0", q:"Serie Exportable", page:1 })).data.mangas;
    const manga = found.find((m) => m.title === "Serie Exportable");
    assert.ok(manga, JSON.stringify(found));
    const details = (await request(base, "manga", { manga:manga.id })).data;
    assert.equal(details.chapters.length, 2);
    assert.equal(details.customCover, false);

    // A folder the page names directly is refused; one registered by the window works.
    let reply = await request(base, "export", {}, { method:"POST", json:{ chapters:details.chapters.map((c) => c.id), folder:target } });
    assert.equal(reply.status, 400);
    const token = "0123456789abcdef0123456789abcdef";
    server.child.stdin.write(`folder ${token} ${target}\n`);
    await wait(300);
    reply = await request(base, "export", {}, { method:"POST", json:{ chapters:details.chapters.map((c) => c.id), folder:token } });
    assert.equal(reply.status, 200, JSON.stringify(reply.data));
    let status = reply.data;
    for (let i = 0; i < 60 && status.running; i++) { await wait(500); status = (await request(base, "export-status")).data; }
    assert.equal(status.written, 2, JSON.stringify(status));
    const out = path.join(target, "Serie Exportable");
    const files = fs.readdirSync(out).sort();
    assert.deepEqual(files, ["Capitulo 1.cbz", "Capitulo 2.cbz"]);
    const listing = execFileSync(python, ["-I", "-c", "import sys, zipfile; z=zipfile.ZipFile(sys.argv[1]); print(z.namelist()); print(z.read('ComicInfo.xml').decode())", path.join(out, files[0])]).toString();
    assert.match(listing, /'001\.webp', '002\.png', 'ComicInfo\.xml'/);
    assert.match(listing, /<Series>Serie Exportable<\/Series>/);

    // Source check page: refused for a source without a website (the local one).
    assert.equal((await request(base, "verify", { source:"0" })).status, 400);
    const verify = await request(base, "verify", { manga:manga.id });
    assert.ok(verify.status === 400 || /^http:\/\/127\.0\.0\.1:\d+\/api\/v1\/webview#/.test(verify.data.url), JSON.stringify(verify));

    // Custom cover: set, served, listed with a version, then restored.
    reply = await raw("custom-cover", { manga:manga.id }, fs.readFileSync(path.join(work, "portada.jpg")));
    assert.equal(reply.status, 200, JSON.stringify(reply.data));
    assert.match(reply.data.cover, /client\/cover\?manga=\d+&v=\d+/);
    const cover = await fetch(new URL(reply.data.cover, base));
    assert.equal(cover.headers.get("content-type"), "image/jpeg");
    const stored = Buffer.from(await cover.arrayBuffer());
    assert.ok(stored.length > 100 && stored[0] === 0xff && stored[1] === 0xd8, "portada guardada como JPEG");
    assert.equal((await request(base, "manga", { manga:manga.id })).data.customCover, true);
    assert.equal((await raw("custom-cover", { manga:manga.id }, Buffer.from("no es imagen"))).status, 400);
    reply = await request(base, "cover-reset", {}, { method:"POST", json:{ manga:manga.id } });
    assert.equal(reply.status, 200, JSON.stringify(reply.data));
    assert.equal(reply.data.customCover, false);
    console.log("PASS: exportar a carpeta registrada, rechazo de rutas directas, portada propia y restaurar");
  } finally {
    assert.equal(await server.stop(), 0, server.errors());
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
