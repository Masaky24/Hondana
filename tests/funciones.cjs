// SPDX-License-Identifier: MPL-2.0
// Functional pass over the v0.2 bridge as a reader would use it. Needs Internet.
// Library, categories, progress, history, bookmarks, settings, per-title meta, library
// update, a download that fails without network, and extension uninstall/reinstall.
// Uses Pepper&Carrot (CC BY) only.
const assert = require("node:assert/strict");
const { setTimeout: delay } = require("node:timers/promises");
const { newProfile, request, bridge } = require("./support.cjs");

const post = (base, route, json) => request(base, route, {}, { method:"POST", json });
const ok = async (promise, label) => {
  const reply = await promise;
  assert.ok(reply.status === 200, label + ": " + reply.status + " " + JSON.stringify(reply.data));
  return reply.data;
};
const evidence = {};

async function installPepper(base) {
  const catalog = await ok(post(base, "extensions"), "catálogo");
  const extension = catalog.find((row) => /pepper.*carrot/i.test(row.name));
  assert.ok(extension, "Pepper&Carrot no está en el catálogo");
  if (!extension.isInstalled) await ok(post(base, "extension", { package:extension.pkgName, action:"install" }), "instalar");
  const sources = await ok(request(base, "sources"), "fuentes");
  const source = sources.find((row) => /pepper/i.test(row.name));
  assert.ok(source);
  return { extension, source };
}

async function run() {
  const profile = newProfile("funciones");
  let current = bridge(profile);
  try {
    let base = await current.ready;
    const { extension, source } = await installPepper(base);
    const browse = await ok(request(base, "browse", { source:source.id, page:1 }), "catálogo de la fuente");
    const work = browse.mangas.find((row) => /pepper.*carrot/i.test(row.title)) || browse.mangas[0];
    const details = await ok(request(base, "manga", { manga:work.id }), "ficha");
    assert.ok(details.chapters.length >= 3, "La ficha trae capítulos");
    const [first, second, third] = [...details.chapters].sort((a, b) => a.sourceOrder - b.sourceOrder);

    // Library and categories.
    await ok(post(base, "library", { manga:work.id, inLibrary:true }), "añadir a biblioteca");
    let library = await ok(request(base, "library"), "biblioteca");
    assert.ok(library.mangas.some((row) => row.id === work.id));
    let categories = await ok(post(base, "category", { action:"create", name:"  Prueba  " }), "crear categoría");
    const created = categories.find((row) => row.name === "Prueba");
    assert.ok(created, "El nombre se guarda sin espacios");
    await ok(post(base, "manga-categories", { manga:work.id, categories:[created.id] }), "asignar categoría");
    library = await ok(request(base, "library"), "biblioteca");
    assert.deepEqual(library.mangas.find((row) => row.id === work.id).categories, [created.id]);
    categories = await ok(post(base, "category", { action:"rename", id:created.id, name:"Leyendo" }), "renombrar");
    assert.ok(categories.some((row) => row.id === created.id && row.name === "Leyendo"));
    assert.equal((await post(base, "category", { action:"create", name:"x".repeat(65) })).status, 400);
    await ok(post(base, "category", { action:"delete", id:created.id }), "borrar categoría");
    library = await ok(request(base, "library"), "biblioteca");
    assert.deepEqual(library.mangas.find((row) => row.id === work.id).categories, [], "Al borrar la categoría el título vuelve a la predeterminada");

    // Progress, resume and history. The reader always loads the pages before saving progress.
    const pageList = await ok(request(base, "pages", { chapter:first.id }), "páginas");
    evidence.pages = pageList.pages.length;
    await ok(post(base, "progress", { chapter:first.id, page:2, finished:false }), "progreso parcial");
    let chapters = (await ok(request(base, "manga", { manga:work.id }), "ficha")).chapters;
    let row = chapters.find((item) => item.id === first.id);
    assert.equal(row.lastPageRead, 2);
    assert.equal(row.read, false);
    const history = (await ok(request(base, "history"), "historial")).rows;
    assert.ok(history.some((item) => item.manga.id === work.id && item.id === first.id), "El historial registra la lectura");
    await ok(post(base, "progress", { chapter:first.id, page:5, finished:true }), "progreso final");
    library = await ok(request(base, "library"), "biblioteca");
    const entry = library.mangas.find((item) => item.id === work.id);
    assert.equal(entry.unread, details.chapters.length - 1, "Leer un capítulo baja los no leídos");

    // Bulk read/unread and bookmarks.
    await ok(post(base, "chapters", { ids:[second.id, third.id], read:true }), "marcar leídos");
    await ok(post(base, "chapters", { ids:[third.id], read:false, bookmarked:true }), "marcar no leído y favorito");
    chapters = (await ok(request(base, "manga", { manga:work.id }), "ficha")).chapters;
    assert.equal(chapters.find((item) => item.id === second.id).read, true);
    row = chapters.find((item) => item.id === third.id);
    assert.equal(row.read, false);
    assert.equal(row.bookmarked, true);
    assert.equal((await post(base, "chapters", { ids:[third.id] })).status, 400, "Sin cambios es un error de entrada");

    // Settings and per-title reader mode survive.
    await ok(post(base, "settings", { value:{ theme:"light", readerMode:"webtoon" } }), "guardar ajustes");
    assert.deepEqual(await ok(request(base, "settings"), "leer ajustes"), { theme:"light", readerMode:"webtoon" });
    await ok(post(base, "manga-meta", { manga:work.id, key:"yomu.lector", value:"vertical" }), "modo por título");
    assert.equal((await ok(request(base, "manga", { manga:work.id }), "ficha")).meta["yomu.lector"], "vertical");

    // Engine-side update options: read, change, reject unknown keys, restore.
    const engineBefore = await ok(request(base, "engine-settings"), "ajustes del motor");
    evidence.engineDefaults = engineBefore;
    const flipped = await ok(post(base, "engine-settings", { value:{ excludeCompleted:!engineBefore.excludeCompleted, globalUpdateInterval:24 } }), "cambiar ajustes del motor");
    assert.equal(flipped.excludeCompleted, !engineBefore.excludeCompleted);
    assert.equal(Number(flipped.globalUpdateInterval), 24);
    assert.equal((await post(base, "engine-settings", { value:{ downloadsPath:"C:/" } })).status, 400, "Rutas del motor fuera de alcance");
    await ok(post(base, "engine-settings", { value:{ excludeCompleted:engineBefore.excludeCompleted,
      globalUpdateInterval:Number(engineBefore.globalUpdateInterval) } }), "restaurar ajustes del motor");

    // Library update runs to the end without errors; updates list answers.
    await ok(post(base, "update-library", { category: 0 }), "actualizar una categoría");
    for (let i = 0; i < 60 && (await request(base, "update-status")).data.running; i++) await new Promise((r) => setTimeout(r, 500));
    await ok(post(base, "update-library", {}), "actualizar biblioteca");
    const until = Date.now() + 120000;
    let status;
    do {
      await delay(1500);
      status = await ok(request(base, "update-status"), "estado de actualización");
    } while (status.running && Date.now() < until);
    assert.equal(status.running, false, "La actualización termina");
    evidence.update = status;
    const updates = (await ok(request(base, "updates"), "novedades")).rows;
    assert.ok(Array.isArray(updates));
    evidence.updates = updates.length;

    // Restart: everything persisted.
    assert.equal(await current.stop(), 0);
    current = bridge(profile);
    base = await current.ready;
    assert.deepEqual(await ok(request(base, "settings"), "ajustes tras reinicio"), { theme:"light", readerMode:"webtoon" });
    chapters = (await ok(request(base, "manga", { manga:work.id }), "ficha tras reinicio")).chapters;
    assert.equal(chapters.find((item) => item.id === third.id).bookmarked, true);
    assert.equal(await current.stop(), 0);

    // Offline: a download must fail visibly and be removable from the queue.
    current = bridge(profile, { offline:true });
    base = await current.ready;
    const target = chapters.find((item) => !item.downloaded && item.id !== first.id) || chapters[chapters.length - 1];
    await ok(post(base, "download", { ids:[target.id] }), "encolar sin red");
    const failUntil = Date.now() + 90000;
    let item;
    do {
      await delay(1500);
      const queue = await ok(request(base, "queue"), "cola");
      item = queue.queue.find((rowItem) => rowItem.chapter.id === target.id);
      evidence.queueRunning = queue.running;
    } while (item && item.state !== "ERROR" && Date.now() < failUntil);
    evidence.offlineDownload = item ? { state:item.state, tries:item.tries } : "fuera de la cola";
    assert.ok(item && item.state === "ERROR", "Sin red la descarga queda en ERROR: " + JSON.stringify(evidence.offlineDownload));
    await ok(post(base, "queue", { action:"remove", ids:[target.id] }), "quitar de la cola");
    const after = await ok(request(base, "queue"), "cola");
    assert.ok(!after.queue.some((rowItem) => rowItem.chapter.id === target.id), "El capítulo sale de la cola");
    assert.equal(await current.stop(), 0);

    // Extension uninstall and reinstall.
    current = bridge(profile);
    base = await current.ready;
    assert.deepEqual(await ok(post(base, "extension", { package:extension.pkgName, action:"uninstall" }), "desinstalar"), { installed:false });
    let sources = await ok(request(base, "sources"), "fuentes");
    assert.ok(!sources.some((rowItem) => rowItem.id === source.id), "La fuente desaparece al desinstalar");
    const installed = await ok(request(base, "installed-extensions"), "instaladas");
    assert.ok(!installed.some((rowItem) => rowItem.pkgName === extension.pkgName));
    assert.deepEqual(await ok(post(base, "extension", { package:extension.pkgName, action:"install" }), "reinstalar"), { installed:true });
    sources = await ok(request(base, "sources"), "fuentes");
    assert.ok(sources.some((rowItem) => rowItem.id === source.id), "La fuente vuelve al reinstalar");
    library = await ok(request(base, "library"), "biblioteca");
    assert.ok(library.mangas.some((rowItem) => rowItem.id === work.id), "La biblioteca conserva el título");
    assert.equal((await post(base, "extension", { package:"../../x", action:"install" })).status, 400);
    console.log(JSON.stringify(evidence));
    console.log("PASS: biblioteca, categorías, progreso, historial, marcadores, ajustes, modo por título, actualización, persistencia, descarga fallida sin red, desinstalar y reinstalar.");
  } finally {
    assert.equal(await current.stop(), 0, current.errors());
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
