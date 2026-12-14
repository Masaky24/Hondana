// SPDX-License-Identifier: MPL-2.0
// Backups against the real engine, temporary profile, no Internet: save to a folder the window
// registered, lose data, check and restore the file, then restore a saved copy by name.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { python, newProfile, request, bridge } = require("./support.cjs");

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  const profile = newProfile("respaldos");
  const target = path.join(profile, "fuera", "respaldos");
  fs.mkdirSync(target, { recursive:true });
  const sample = path.join(profile, "fuera", "c.cbz");
  execFileSync(python, ["-I", "-c", `
import io, sys, zipfile
from PIL import Image
b = io.BytesIO(); Image.new("RGB", (8, 12), "gray").save(b, format="PNG")
with zipfile.ZipFile(sys.argv[1], "w") as z:
    z.writestr("001.png", b.getvalue()); z.writestr("002.png", b.getvalue())
c = io.BytesIO(); Image.new("RGBA", (1200, 1800), (200, 30, 60, 255)).save(c, format="PNG")
open(sys.argv[1] + ".portada.png", "wb").write(c.getvalue())
`, sample]);
  const server = bridge(profile);
  const base = await server.ready;
  assert.ok(base, server.errors());
  const post = (route, json) => request(base, route, {}, { method:"POST", json });
  const raw = (route, body) => {
    const url = new URL("client/" + route, base);
    return fetch(url, { method:"POST", headers:{ Origin:url.origin, "Content-Type":"application/octet-stream" }, body })
      .then(async (reply) => ({ status:reply.status, data:await reply.json() }));
  };
  const finish = async (started) => {
    let status = started.status;
    for (let i = 0; i < 120 && !["SUCCESS", "FAILURE"].includes(status?.state); i++) {
      await wait(500);
      status = (await request(base, "backup-status", { id:started.id })).data;
    }
    assert.equal(status.state, "SUCCESS", JSON.stringify(status));
  };
  try {
    for (let i = 0; i < 90 && (await request(base, "sources").catch(() => ({ status:0 }))).status !== 200; i++) await wait(1000);
    for (const n of [1, 2]) {
      const url = new URL("client/import-series", base);
      url.search = new URLSearchParams({ series:"Serie Respaldada", name:`Capitulo ${n}.cbz` });
      const reply = await fetch(url, { method:"POST", headers:{ Origin:url.origin, "Content-Type":"application/octet-stream" }, body:fs.readFileSync(sample) });
      assert.equal(reply.status, 201);
    }
    const manga = (await request(base, "browse", { source:"0", page:1 })).data.mangas.find((m) => m.title === "Serie Respaldada");
    assert.ok(manga);
    assert.equal((await post("library", { manga:manga.id, inLibrary:true })).status, 200);
    const first = (await request(base, "manga", { manga:manga.id })).data.chapters.find((c) => c.name.includes("1"));
    assert.equal((await post("progress", { chapter:first.id, page:1, finished:true })).status, 200);

    // A custom cover, shrunk to fit in the backup.
    let cover = await raw("custom-cover?manga=" + manga.id, fs.readFileSync(sample + ".portada.png"));
    assert.equal(cover.status, 200, JSON.stringify(cover.data));

    // Save: refused without a folder from the window, accepted with one.
    assert.equal((await post("backup", { folder:target })).status, 400);
    const token = "fedcba9876543210fedcba9876543210";
    server.child.stdin.write(`folder ${token} ${target}\n`);
    await wait(300);
    let reply = await post("backup", { folder:token });
    assert.equal(reply.status, 200, JSON.stringify(reply.data));
    const file = path.join(target, reply.data.name);
    const bytes = fs.readFileSync(file);
    assert.deepEqual([...bytes.subarray(0, 2)], [0x1f, 0x8b]);

    // Lose the data, the custom cover included.
    assert.equal((await post("cover-reset", { manga:manga.id })).status, 200);
    assert.equal((await post("library", { manga:manga.id, inLibrary:false })).status, 200);
    assert.equal((await post("chapters", { ids:[first.id], read:false, lastPageRead:0 })).status, 200);
    let library = (await request(base, "library")).data;
    assert.ok(!library.mangas.some((m) => m.id === manga.id));

    // Check and restore from the file.
    assert.equal((await raw("backup-check", Buffer.from("no es un respaldo de verdad"))).status, 400);
    reply = await raw("backup-check", bytes);
    assert.equal(reply.status, 200, JSON.stringify(reply.data));
    assert.deepEqual(reply.data.missingSources, []);
    reply = await raw("backup-restore", bytes);
    assert.equal(reply.status, 200, JSON.stringify(reply.data));
    await finish(reply.data);
    library = (await request(base, "library")).data;
    assert.ok(library.mangas.some((m) => m.id === manga.id), "el título vuelve a la biblioteca");
    const again = (await request(base, "manga", { manga:manga.id })).data.chapters.find((c) => c.id === first.id);
    assert.equal(again.read, true, "el progreso vuelve");
    const details = (await request(base, "manga", { manga:manga.id })).data;
    assert.equal(details.customCover, true, "la portada propia vuelve con el respaldo");
    const image = await fetch(new URL(details.cover, base));
    assert.equal(image.headers.get("content-type"), "image/jpeg");
    assert.ok((await image.arrayBuffer()).byteLength < 300000, "la portada se guarda reducida");

    // A safety copy was made; restoring a saved copy by name works and bad names are refused.
    const listing = (await request(base, "backups")).data;
    const safety = listing.files.find((f) => f.safety);
    assert.ok(safety, JSON.stringify(listing));
    assert.equal((await post("backup-check-saved", { name:"../" + reply.data.safety })).status, 400);
    reply = await post("backup-check-saved", { name:safety.name });
    assert.equal(reply.status, 200, JSON.stringify(reply.data));
    reply = await post("backup-restore-saved", { name:safety.name });
    assert.equal(reply.status, 200, JSON.stringify(reply.data));
    await finish(reply.data);

    // The engine's built-in category must not come back as a plain "Default" one.
    const categories = (await request(base, "library")).data.categories;
    assert.deepEqual(categories.filter((c) => c.name.toLowerCase() === "default" && !c.default), [], JSON.stringify(categories));

    // Automatic backup settings.
    const before = (await request(base, "engine-settings")).data;
    reply = await post("engine-settings", { value:{ backupInterval:3, backupTTL:30 } });
    assert.equal(reply.status, 200, JSON.stringify(reply.data));
    assert.equal(reply.data.backupInterval, 3);
    assert.equal((await post("engine-settings", { value:{ backupTTL:500 } })).status, 400);
    await post("engine-settings", { value:{ backupInterval:before.backupInterval, backupTTL:before.backupTTL } });
    console.log("PASS: respaldo en carpeta elegida, restaurar archivo con copia previa, restaurar copia guardada y ajustes automáticos ("
      + bytes.length + " bytes).");
  } finally {
    assert.equal(await server.stop(), 0, server.errors());
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
