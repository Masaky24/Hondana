/* SPDX-License-Identifier: MPL-2.0 */
"use strict";

const byId = (id) => document.getElementById(id);
const source = byId("source");
const query = byId("query");
const results = byId("results");
const chapters = byId("chapters");
const previous = byId("previous");
const next = byId("next");
const page = byId("page");
const readerStatus = byId("reader-status");
const reader = byId("reader");
const canvas = byId("reader-canvas");
const readerSheet = byId("reader-sheet");
const webtoonPages = byId("webtoon-pages");
const readerMode = byId("reader-mode");
const readerFit = byId("reader-fit");
const zoomOut = byId("zoom-out");
const zoomReset = byId("zoom-reset");
const zoomIn = byId("zoom-in");
const minZoom = 50;
const maxZoom = 300;
const zoomStep = 25;
const catalogView = byId("catalog-view");
const catalogTitle = byId("catalog-title");
const catalogEntries = byId("catalog-entries");
const catalogBody = catalogEntries.parentElement;
const catalogPrev = byId("catalog-prev");
const catalogNext = byId("catalog-next");
const backToCatalog = byId("back-to-catalog");
let catalogPage = null;
const stages = new Map();
let pages = [];
let current = 0;
let zoom = 100;
let pageProgress = 0;
let webtoonObserver = null;

async function fetchJson(route, params, signal) {
  const url = new URL("client/" + route, location.href);
  url.search = new URLSearchParams(params);
  const response = await fetch(url, { signal });
  const data = await response.json();
  if (data.code === "engine_unavailable") {
    byId("engine-status").textContent = "Suwayomi desconectado";
  }
  if (!response.ok) throw new Error(data.error || "La solicitud falló.");
  return data;
}

function cancel(stage) {
  stages.get(stage)?.abort();
  stages.delete(stage);
}

async function request(stage, endpoint, params, status, pending, display) {
  cancel(stage);
  const control = new AbortController();
  stages.set(stage, control);
  status.textContent = pending;
  try {
    const response = await fetchJson(endpoint, params, control.signal);
    if (!control.signal.aborted) display(response);
  } catch (error) {
    if (!control.signal.aborted) {
      status.textContent = error instanceof TypeError
        ? "Se perdió la conexión con Yomu-Mihon. Vuelve a abrir la aplicación."
        : error.message;
      if (error instanceof TypeError) byId("engine-status").textContent = "Conexión local interrumpida";
    }
  } finally {
    if (stages.get(stage) === control) stages.delete(stage);
  }
}

function selectEntry(list, entry) {
  for (const button of list.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button === entry));
  }
}

function renderCover(button, row, index) {
  const cover = document.createElement("span");
  cover.className = "cover-frame";

  const empty = document.createElement("span");
  empty.className = "cover-missing";
  empty.textContent = "Sin carátula";
  empty.setAttribute("aria-hidden", "true");
  empty.hidden = Boolean(row.cover);
  cover.append(empty);

  if (row.cover) {
    const image = document.createElement("img");
    image.alt = "";
    image.width = 240;
    image.height = 360;
    image.decoding = "async";
    if (index === 0) image.fetchPriority = "high";
    if (index > 3) image.loading = "lazy";
    image.addEventListener("error", () => {
      image.hidden = true;
      empty.hidden = false;
    }, { once: true });
    image.src = row.cover;
    cover.append(image);
  }

  const title = document.createElement("span");
  title.className = "cover-title";
  title.textContent = row.title;
  button.append(cover, title);
}

function renderEntries(list, rows, label, open, withCovers = false) {
  list.replaceChildren(...rows.map((row, index) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    if (withCovers) {
      button.className = "cover-card";
      renderCover(button, row, index);
    } else {
      button.textContent = row[label];
    }
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      selectEntry(list, button);
      open(row);
    });
    item.append(button);
    return item;
  }));
}

function updateControls() {
  previous.disabled = current === 0;
  next.disabled = current + 1 >= pages.length;
  byId("counter").textContent = pages.length ? (current + 1) + " / " + pages.length : "—";
  zoomOut.disabled = !pages.length || zoom <= minZoom;
  zoomIn.disabled = !pages.length || zoom >= maxZoom;
  zoomReset.disabled = !pages.length;
}

function readerPadding() {
  return parseFloat(getComputedStyle(readerSheet).paddingTop);
}

function sizeWebtoonTail() {
  const last = webtoonPages.lastElementChild;
  if (!last) return;
  // Let the last image reach the top even when it is shorter than the viewport.
  const height = Math.max(0, canvas.clientHeight - 2 * readerPadding() - last.offsetHeight);
  webtoonPages.style.setProperty("--webtoon-tail", height + "px");
}

function sizeReader() {
  if (!canvas.clientWidth) return;
  const inset = 2 * readerPadding();
  const availableWidth = Math.max(1, canvas.clientWidth - inset);
  if (readerMode.value === "webtoon") {
    webtoonPages.style.width = Math.min(availableWidth, 900) * zoom / 100 + "px";
    sizeWebtoonTail();
  } else if (!page.hidden) {
    let width = availableWidth;
    if (readerFit.value === "page") {
      const availableHeight = Math.max(1, canvas.clientHeight - inset);
      width = Math.min(width, availableHeight * page.naturalWidth / page.naturalHeight);
    }
    page.style.width = width * zoom / 100 + "px";
  }
}

function centerReader() {
  canvas.scrollLeft = (canvas.scrollWidth - canvas.clientWidth) / 2;
}

function webtoonPosition() {
  const frames = webtoonPages.children;
  const top = canvas.scrollTop + readerPadding();
  let first = 0;
  let last = frames.length - 1;
  while (first < last) {
    const middle = Math.ceil((first + last) / 2);
    if (frames[middle].offsetTop <= top + 1) first = middle;
    else last = middle - 1;
  }
  const frame = frames[first];
  return { index: first, fraction: Math.max(0, top - frame.offsetTop) / Math.max(1, frame.offsetHeight) };
}

function syncWebtoonCounter() {
  const { index } = webtoonPosition();
  if (index !== current) {
    current = index;
    updateControls();
  }
}

function scrollToWebtoon({ index, fraction }) {
  const frame = webtoonPages.children[index];
  canvas.scrollTop = frame.offsetTop - readerPadding() + fraction * frame.offsetHeight;
  syncWebtoonCounter();
}

function readingPosition() {
  if (!webtoonPages.hidden) return webtoonPosition();
  const fraction = page.hidden ? pageProgress : canvas.scrollTop / Math.max(1, page.offsetHeight);
  return { index: current, fraction };
}

function resizeReading(position = readingPosition()) {
  sizeReader();
  if (!webtoonPages.hidden) scrollToWebtoon(position);
  else if (!page.hidden) canvas.scrollTop = position.fraction * page.offsetHeight;
}

function applyZoom(value) {
  const position = readingPosition();
  zoom = value;
  zoomReset.textContent = zoom + " %";
  zoomReset.setAttribute("aria-label", "Restablecer zoom, " + zoom + " %");
  updateControls();
  resizeReading(position);
  centerReader();
}

function readerPageUrl(path) {
  const url = new URL(path, location.href);
  return url.origin === location.origin ? url.href : null;
}

function renderWebtoon(first) {
  const observer = new IntersectionObserver((entries) => {
    if (observer !== webtoonObserver) return;
    for (const { target, isIntersecting } of entries) {
      const image = target.querySelector("img");
      if (!image) continue;
      if (isIntersecting) {
        if (!image.hasAttribute("src") && target.querySelector("button").hidden) image.src = image.dataset.url;
      } else {
        image.removeAttribute("src");
      }
    }
  }, { root: canvas, rootMargin: "1200px 0px" });
  webtoonObserver = observer;
  const frames = document.createDocumentFragment();
  pages.forEach((path, index) => {
    const frame = document.createElement("div");
    frame.className = "webtoon-frame";
    const image = document.createElement("img");
    image.alt = "Página " + (index + 1) + " de " + pages.length;
    image.decoding = "async";
    if (index === first) image.fetchPriority = "high";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "Reintentar página " + (index + 1);
    retry.hidden = true;
    const url = readerPageUrl(path);
    image.addEventListener("load", () => {
      if (!frame.isConnected || !image.hasAttribute("src") || webtoonPages.hidden) return;
      const position = readingPosition();
      frame.style.aspectRatio = image.naturalWidth + " / " + image.naturalHeight;
      if (frame === webtoonPages.lastElementChild) sizeWebtoonTail();
      scrollToWebtoon(position);
    });
    image.addEventListener("error", () => {
      if (!image.hasAttribute("src")) return;
      image.hidden = true;
      retry.hidden = false;
    });
    retry.addEventListener("click", () => {
      retry.hidden = true;
      image.hidden = false;
      image.src = url;
    });
    if (url) {
      image.dataset.url = url;
      frame.append(image, retry);
      if (index === first) image.src = url;
      observer.observe(frame);
    } else {
      frame.textContent = "No se pudo abrir la página " + (index + 1) + ".";
    }
    frames.append(frame);
  });
  webtoonPages.replaceChildren(frames);
  webtoonPages.hidden = false;
  sizeReader();
  centerReader();
}

function clearWebtoon() {
  webtoonObserver?.disconnect();
  webtoonObserver = null;
  webtoonPages.hidden = true;
  webtoonPages.replaceChildren();
}

function resetReader(title, message) {
  cancel("pages");
  reading = null;
  downloadButton.hidden = true;
  downloadStatus.textContent = "";
  pages = [];
  current = 0;
  pageProgress = 0;
  page.hidden = true;
  page.removeAttribute("src");
  clearWebtoon();
  updateControls();
  byId("chapter-title").textContent = title;
  readerStatus.textContent = message;
}

function showPage(index, fraction = 0) {
  if (index < 0 || index >= pages.length) return;
  current = index;
  updateControls();
  if (readerMode.value === "webtoon") {
    readerStatus.textContent = "";
    if (webtoonPages.hidden) renderWebtoon(index);
    scrollToWebtoon({ index, fraction });
    return;
  }
  pageProgress = fraction;
  page.hidden = true;
  page.alt = "Página " + (index + 1) + " de " + pages.length;
  readerStatus.textContent = "Cargando página…";
  const imageUrl = readerPageUrl(pages[index]);
  if (!imageUrl) {
    readerStatus.textContent = "No se pudo abrir esta página.";
    return;
  }
  if (page.src === imageUrl && page.complete && page.naturalWidth) {
    revealPage();
  } else {
    page.src = imageUrl;
  }
}

function revealPage() {
  if (!pages.length || readerMode.value === "webtoon") return;
  page.hidden = false;
  readerStatus.textContent = "";
  sizeReader();
  canvas.scrollTop = pageProgress * page.offsetHeight;
  centerReader();
}

page.addEventListener("load", revealPage);
page.addEventListener("error", () => {
  if (!pages.length || readerMode.value === "webtoon") return;
  page.hidden = true;
  readerStatus.textContent = "No se pudo abrir esta página. Vuelve a elegir el capítulo.";
});
previous.addEventListener("click", () => showPage(current - 1));
next.addEventListener("click", () => showPage(current + 1));
readerMode.addEventListener("change", () => {
  const { index, fraction } = readingPosition();
  const mode = readerMode.value;
  byId("reader-fit-option").hidden = mode === "webtoon";
  byId("reader-page-controls").dir = mode === "manga" ? "rtl" : "ltr";
  page.hidden = true;
  page.removeAttribute("src");
  clearWebtoon();
  showPage(index, fraction);
});
readerFit.addEventListener("change", () => {
  sizeReader();
  canvas.scrollTop = 0;
  centerReader();
});
zoomOut.addEventListener("click", () => applyZoom(Math.max(minZoom, zoom - zoomStep)));
zoomReset.addEventListener("click", () => applyZoom(100));
zoomIn.addEventListener("click", () => applyZoom(Math.min(maxZoom, zoom + zoomStep)));
new ResizeObserver(() => {
  if (canvas.clientWidth) resizeReading();
}).observe(canvas);
canvas.addEventListener("scroll", () => {
  if (!reader.hidden && !webtoonPages.hidden) syncWebtoonCounter();
});

function openChapter(chapter) {
  catalogView.hidden = true;
  reader.hidden = false;
  backToCatalog.hidden = !catalogPage?.number;
  resetReader(chapter.label || chapter.name, "Cargando capítulo…");
  reading = chapter;
  showDownloadStatus(chapter);
  request("pages", "pages", { chapter: chapter.id }, readerStatus, "Cargando capítulo…", (data) => {
    pages = data.pages;
    if (pages.length) showPage(0);
    else readerStatus.textContent = "Este capítulo no tiene páginas.";
  });
}

function openManga(manga, autoOpen = false) {
  resetReader("Lector", "Selecciona un capítulo para empezar.");
  chapters.replaceChildren();
  byId("chapter-list").hidden = false;
  byId("book-title").textContent = manga.title;
  const status = byId("chapter-status");
  request("chapters", "chapters", { manga: manga.id }, status, "Cargando capítulos…", (data) => {
    status.textContent = data.length ? "Capítulos" : "No se encontraron capítulos.";
    renderEntries(chapters, data, "name", openChapter);
    if (autoOpen && data.length) {
      selectEntry(chapters, chapters.querySelector("button"));
      openChapter(data[0]);
    }
  });
}

function clearSelection() {
  resetCatalog();
  cancel("search");
  cancel("chapters");
  resetReader("Lector", "Selecciona un capítulo para empezar.");
  byId("chapter-list").hidden = true;
  byId("search-status").textContent = "";
  results.replaceChildren();
  chapters.replaceChildren();
}

function searchTitles(title, openExact = false) {
  clearSelection();
  const status = byId("search-status");
  if (!title) {
    status.textContent = "Escribe el título que quieres buscar.";
    query.focus();
    return;
  }
  request("search", "search", { source: source.value, q: title }, status, "Buscando…", (data) => {
    status.textContent = data.length ? "Resultados" : "No se encontraron títulos.";
    renderEntries(results, data, "title", openManga);
    if (openExact) {
      const index = data.findIndex((book) => book.title === title);
      if (index >= 0) {
        selectEntry(results, results.querySelectorAll("button")[index]);
        openManga(data[index], true);
      }
    }
  });
}

function openLocalTitle(title) {
  source.value = "0";
  query.value = title;
  searchTitles(title, true);
}

const browseButton = byId("browse");
const catalogRetry = byId("catalog-retry");
source.addEventListener("change", () => startCatalog());
function openCatalog(focus = false) {
  reader.hidden = true;
  catalogView.hidden = false;
  browseButton.hidden = true;
  if (focus) catalogTitle.focus();
}

function resetCatalog() {
  cancel("catalog");
  catalogPage = null;
  browseButton.hidden = !source.value;
  catalogView.hidden = true;
  reader.hidden = false;
  backToCatalog.hidden = true;
  catalogEntries.replaceChildren();
}

function setCatalogControls(pending = false) {
  catalogPrev.setAttribute("aria-disabled", String(pending || !catalogPage || catalogPage.number <= 1));
  catalogNext.setAttribute("aria-disabled", String(pending || !catalogPage?.hasNextPage));
}

async function loadCatalogPage(number) {
  const state = catalogPage;
  if (!state || stages.has("catalog")) return;
  setCatalogControls(true);
  catalogRetry.hidden = true;
  await request("catalog", "browse", { source: state.source, page: number },
    byId("catalog-status"), "Cargando página " + number + "…", (data) => {
      if (catalogPage !== state) return;
      if (!data.mangas.length && number > 1) {
        state.hasNextPage = false;
        byId("catalog-status").textContent = "Llegaste al final del catálogo.";
        return;
      }
      state.number = number;
      state.hasNextPage = data.hasNextPage;
      byId("catalog-page").textContent = "Página " + number;
      const count = data.mangas.length;
      byId("catalog-status").textContent = count
        ? count + (count === 1 ? " título en esta página." : " títulos en esta página.")
        : "La fuente no devolvió títulos.";
      renderEntries(catalogEntries, data.mangas, "title", (manga) => {
        openManga(manga);
        byId("book-title").focus();
      }, true);
      catalogBody.scrollTop = 0;
    });
  if (catalogPage === state) {
    setCatalogControls();
    catalogRetry.hidden = state.number !== 0;
  }
}

function startCatalog(focus = false) {
  if (!source.value) return;
  if (catalogPage?.source === source.value && catalogPage.number) {
    openCatalog(focus);
    return;
  }
  clearSelection();
  catalogPage = { source: source.value, number: 0, hasNextPage: false };
  catalogTitle.textContent = "Catálogo · " + source.selectedOptions[0].textContent;
  byId("catalog-page").textContent = "Página 1";
  openCatalog(focus);
  loadCatalogPage(1);
}
browseButton.addEventListener("click", () => startCatalog(true));
catalogRetry.addEventListener("click", () => loadCatalogPage(1));
catalogPrev.addEventListener("click", () => {
  if (catalogPrev.getAttribute("aria-disabled") === "false") loadCatalogPage(catalogPage.number - 1);
});
catalogNext.addEventListener("click", () => {
  if (catalogNext.getAttribute("aria-disabled") === "false") loadCatalogPage(catalogPage.number + 1);
});
backToCatalog.addEventListener("click", () => openCatalog(true));
byId("search-form").addEventListener("submit", (event) => {
  event.preventDefault();
  searchTitles(query.value.trim());
});
byId("demo").addEventListener("click", () => openLocalTitle("La estación de lluvia"));

const chapterFile = byId("chapter-file");
chapterFile.addEventListener("change", async () => {
  const file = chapterFile.files[0];
  if (!file) return;
  chapterFile.disabled = true;
  const status = byId("import-status");
  status.textContent = "Importando capítulo…";
  try {
    if (!file.size || file.size > 256 * 1024 * 1024) throw new Error("El archivo debe pesar entre 1 byte y 256 MB.");
    const url = new URL("client/import", location.href);
    url.searchParams.set("name", file.name);
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: file,
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "No se pudo importar el capítulo.");
    status.textContent = "Capítulo importado.";
    openLocalTitle(data.title);
  } catch (error) {
    status.textContent = error instanceof TypeError
      ? "Se perdió la conexión durante la importación. Intenta de nuevo."
      : error.message;
  } finally {
    chapterFile.value = "";
    chapterFile.disabled = false;
  }
});

document.addEventListener("keydown", (event) => {
  if (reader.hidden || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      || event.target.closest("input, select, textarea, [contenteditable]")) return;
  if (readerMode.value === "webtoon") {
    if (webtoonPages.hidden) return;
    const distance = { ArrowUp: -48, ArrowDown: 48, PageUp: -canvas.clientHeight * 0.9, PageDown: canvas.clientHeight * 0.9 };
    if (!Object.hasOwn(distance, event.key)) return;
    canvas.scrollBy(0, distance[event.key]);
    event.preventDefault();
    return;
  }
  const manga = readerMode.value === "manga";
  const forward = manga ? "ArrowLeft" : "ArrowRight";
  const backward = manga ? "ArrowRight" : "ArrowLeft";
  if (event.key === forward && !next.disabled) showPage(current + 1);
  else if (event.key === backward && !previous.disabled) showPage(current - 1);
  else return;
  event.preventDefault();
});

async function showDownloadStatus(chapter) {
  try {
    const status = await fetchJson("download", { chapter: chapter.id });
    await monitorDownload(chapter, status);
  } catch (error) {
    if (chapter === reading) downloadStatus.textContent = error.message;
  }
}
async function postJson(route, params) {
  const url = new URL("client/" + route, location.href);
  url.search = new URLSearchParams(params);
  const response = await fetch(url, { method: "POST" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "No se pudo completar la solicitud.");
  return data;
}

let extensions = [];
const extensionFilter = byId("extension-filter");
const extensionStatus = byId("extension-status");

function renderExtensions() {
  const filter = extensionFilter.value.trim().toLocaleLowerCase();
  const matches = extensions.filter((extension) =>
    (extension.name + " " + extension.lang).toLocaleLowerCase().includes(filter));
  const rows = matches.slice(0, 50);
  extensionStatus.textContent = matches.length > rows.length
    ? "Primeras 50 coincidencias. Escribe para filtrar."
    : matches.length === 1 ? "1 coincidencia." : matches.length + " coincidencias.";
  byId("extension-entries").replaceChildren(...rows.map((extension) => {
    const item = document.createElement("li");
    const action = document.createElement("button");
    action.type = "button";
    action.textContent = extension.isInstalled ? extension.name + " · Instalada" : "Instalar " + extension.name;
    action.disabled = extension.isInstalled;
    action.addEventListener("click", async () => {
      action.disabled = true;
      extensionStatus.textContent = "Instalando " + extension.name + "…";
      try {
        const before = new Set(Array.from(source.options, (option) => option.value));
        await postJson("install", { package: extension.pkgName });
        extension.isInstalled = true;
        const items = await refreshSources();
        const added = items.filter(({ id }) => !before.has(id));
        if (added.length === 1) {
          source.value = added[0].id;
          source.dispatchEvent(new Event("change"));
        }
        renderExtensions();
        extensionStatus.textContent = extension.name + " está disponible en Fuente.";
      } catch (error) {
        action.disabled = extension.isInstalled;
        extensionStatus.textContent = error.message;
      }
    });
    item.append(action);
    return item;
  }));
}

extensionFilter.addEventListener("input", renderExtensions);
byId("load-extensions").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  extensionStatus.textContent = "Consultando Keiyoushi…";
  try {
    extensions = await postJson("extensions", {});
    extensionFilter.disabled = false;
    renderExtensions();
  } catch (error) {
    extensionStatus.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

function refreshDownloads() {
  const status = byId("downloads-status");
  request("downloads", "downloads", {}, status, "Buscando descargas…", (rows) => {
    status.textContent = rows.length ? "" : "Aún no hay capítulos descargados.";
    const items = rows.map((row) => ({ ...row, label: row.manga.title + " · " + row.name }));
    renderEntries(byId("downloaded-entries"), items, "label", openChapter);
  });
}

byId("downloads").addEventListener("toggle", (event) => {
  if (event.currentTarget.open) refreshDownloads();
});

const downloadButton = byId("download");
const downloadStatus = byId("download-status");
let reading = null;

function applyDownload(state) {
  const messages = {
    QUEUED: "En cola…",
    DOWNLOADING: "Descargando…",
    FINISHED: "Disponible sin conexión",
    LOCAL: "Archivo local",
    ERROR: "No se pudo descargar. Intenta de nuevo.",
    NONE: "",
  };
  const active = state.state === "QUEUED" || state.state === "DOWNLOADING";
  downloadStatus.textContent = messages[state.state] || "";
  downloadButton.hidden = state.state === "LOCAL" || state.state === "FINISHED";
  downloadButton.disabled = active;
  return active;
}

async function monitorDownload(chapter, state) {
  for (let attempt = 0; chapter === reading && applyDownload(state); attempt++) {
    if (attempt >= 60) {
      downloadStatus.textContent = "La descarga sigue activa. Consulta Descargas al terminar.";
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1800));
    if (chapter !== reading) return;
    state = await fetchJson("download", { chapter: chapter.id });
  }
  if (chapter === reading && state.state === "FINISHED" && byId("downloads").open) refreshDownloads();
}

downloadButton.addEventListener("click", async () => {
  const chapter = reading;
  if (!chapter) return;
  downloadButton.disabled = true;
  downloadStatus.textContent = "Solicitando descarga…";
  try {
    const status = await postJson("download", { chapter: chapter.id });
    await monitorDownload(chapter, status);
  } catch (error) {
    if (chapter !== reading) return;
    downloadStatus.textContent = error.message;
    downloadButton.disabled = false;
  }
});

async function refreshSources() {
  const selected = source.value;
  const items = await fetchJson("sources", {});
  source.replaceChildren(...items.map(({ id, name }) => new Option(name, id)));
  if (items.some(({ id }) => id === selected)) source.value = selected;
  source.disabled = !items.length;
  byId("search").disabled = !items.length;
  byId("engine-status").textContent = items.length ? "Suwayomi conectado" : "No hay fuentes disponibles";
  const hasLocal = items.some(({ id }) => id === "0");
  byId("demo").disabled = !hasLocal;
  chapterFile.disabled = !hasLocal;
  browseButton.hidden = !items.length || !catalogView.hidden;
  return items;
}

refreshSources().then(() => startCatalog()).catch(() => {
  byId("engine-status").textContent = "No se pudo cargar Suwayomi. Vuelve a abrir la aplicación.";
});
