/* SPDX-License-Identifier: MPL-2.0 */
import { openReader, closeReader, readerOpen, MODES, FITS, TAP_LAYOUTS } from "./reader.js";

/* =================================================================== */
/* Icons (own simple line set)                                          */
const ICONS = {
  library: '<path d="M4 4h4v16H4zM10 4h4v16h-4z"/><path d="M16.5 5.2l3.8-1 3 15.5-3.8 1z" transform="translate(-2.6 .3)"/>',
  updates: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  history: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  explore: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>',
  more: '<circle cx="12" cy="6" r="1.3" class="fill"/><circle cx="12" cy="12" r="1.3" class="fill"/><circle cx="12" cy="18" r="1.3" class="fill"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  sort: '<path d="M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  refresh: '<path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M19 4v4h-4"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  heartFill: '<path class="fill" d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  label: '<path d="M4 5h9l7 7-7 7H4z"/><circle cx="8.5" cy="12" r="1.2" class="fill"/>',
  play: '<path class="fill" d="M8 5.5v13l10.5-6.5z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  checkAll: '<path d="M2.5 12.5l4.5 4.5 9.5-9.5M11 17l9.5-9.5"/>',
  bookmark: '<path d="M7 4h10v16l-5-4-5 4z"/>',
  bookmarkFill: '<path class="fill" d="M7 4h10v16l-5-4-5 4z"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  fullscreen: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  "skip-prev": '<path d="M7 5v14"/><path class="fill" d="M18 5.5v13L9 12z"/>',
  "skip-next": '<path d="M17 5v14"/><path class="fill" d="M6 5.5v13L15 12z"/>',
  mode: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  zoom: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4M8.5 11h5M11 8.5v5"/>',
  tune: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M5 19h4L19 9l-4-4L5 15z"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17"/>',
  extension: '<path d="M9 4h3v3a1.5 1.5 0 0 0 3 0V4h4v5h-3a1.5 1.5 0 0 0 0 3h3v7h-6v-3a1.5 1.5 0 0 0-3 0v3H5v-6h3a1.5 1.5 0 0 0 0-3H5V4z"/>',
  folder: '<path d="M3.5 7a2 2 0 0 1 2-2H10l2 2h6.5a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c1-4 4-5.5 7-5.5s6 1.5 7 5.5"/>',
  source: '<path d="M5 5h14v14H5z"/><path d="M9 9h6v6H9z"/>',
  status: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12h4"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  keyboard: '<rect x="3" y="6.5" width="18" height="11" rx="2"/><path d="M7 10.5h.01M10 10.5h.01M13 10.5h.01M16 10.5h.01M8 14h8"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.6-1 1-1.9-.6-.9-.2-2.1 1-2.1h2a4 4 0 0 0 4-4c0-5-3.8-9-8-9z"/><circle cx="8" cy="11" r="1.1" class="fill"/><circle cx="11" cy="7.5" r="1.1" class="fill"/><circle cx="15.5" cy="8.5" r="1.1" class="fill"/>',
  import: '<path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 14v5h14v-5"/>',
};
function icon(name, extra = "") {
  const span = document.createElement("span");
  span.className = "ico " + extra;
  span.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || "") + "</svg>";
  return span;
}
function hydrateIcons(scope = document) {
  for (const node of scope.querySelectorAll("[data-icon]")) {
    node.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[node.dataset.icon] || "") + "</svg>";
  }
}

/* =================================================================== */
/* DOM helpers                                                          */
function fill(node, ...children) {
  node.replaceChildren(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
}
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key === "style") node.style.cssText = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}
const view = document.getElementById("view");
const dialog = document.getElementById("dialog");

function toast(message, error = false) {
  const node = el("div", { class: "toast" + (error ? " error" : ""), text: message });
  document.getElementById("toasts").append(node);
  setTimeout(() => node.remove(), error ? 5200 : 2800);
}

function coverImage(src, label = "", eager = false) {
  const frame = el("div", { class: "cover" });
  const placeholder = el("div", { class: "placeholder", text: label });
  frame.append(placeholder);
  if (src) {
    const image = el("img", { alt: "", loading: eager ? "eager" : "lazy", decoding: "async" });
    image.addEventListener("load", () => { image.classList.add("ready"); placeholder.remove(); }, { once: true });
    // A cover can fail while the source is busy: try once more before keeping the title card.
    let retried = false;
    image.addEventListener("error", () => {
      if (retried || !image.isConnected) { image.remove(); return; }
      retried = true;
      setTimeout(() => { if (image.isConnected) image.src = src + (src.includes("?") ? "&" : "?") + "r=1"; }, 2500);
    });
    image.src = src;
    frame.prepend(image);
  }
  return frame;
}

function thumb(src) {
  const box = el("div", { class: "thumb" });
  if (src) {
    const image = el("img", { alt: "", loading: "lazy", decoding: "async" });
    // A cover can fail while the source is busy: try once more before keeping the title card.
    let retried = false;
    image.addEventListener("error", () => {
      if (retried || !image.isConnected) { image.remove(); return; }
      retried = true;
      setTimeout(() => { if (image.isConnected) image.src = src + (src.includes("?") ? "&" : "?") + "r=1"; }, 2500);
    });
    image.src = src;
    box.append(image);
  }
  return box;
}

const dateFormat = new Intl.DateTimeFormat("es", { day: "numeric", month: "short", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit" });
const dateTimeText = (ms) => dateFormat.format(new Date(ms)) + " · " + timeFormat.format(new Date(ms));
function toDate(value) {
  if (!value) return null;
  // Suwayomi stores some dates in seconds and source dates in milliseconds.
  return new Date(value < 1e11 ? value * 1000 : value);
}
function dayLabel(value) {
  const date = toDate(value);
  if (!date) return "Sin fecha";
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const diff = Math.floor((start - new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) / 864e5);
  if (diff <= 0) return "Hoy";
  if (diff === 1) return "Ayer";
  if (diff < 7) return "Hace " + diff + " días";
  return dateFormat.format(date);
}
function shortDate(value) {
  const date = toDate(value);
  return date ? dateFormat.format(date) : "";
}

function menu(anchor, items) {
  document.querySelector(".menu")?.remove();
  const node = el("div", { class: "menu", role: "menu" });
  for (const item of items) {
    if (!item) continue;
    if (item === "-") { node.append(el("hr")); continue; }
    if (item.label && !item.action) { node.append(el("div", { class: "menu-label", text: item.label })); continue; }
    node.append(el("button", {
      type: "button", role: item.checked === undefined ? "menuitem" : "menuitemradio",
      "aria-checked": item.checked === undefined ? null : item.checked === "exclude" ? "mixed" : String(Boolean(item.checked)),
      onclick: () => { node.remove(); item.action(); },
    }, item.icon ? icon(item.icon) : item.checked !== undefined ? icon(item.checked === "exclude" ? "close" : item.checked ? "check" : "", "") : null, el("span", { text: item.text })));
  }
  document.body.append(node);
  const rect = anchor instanceof Element ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, bottom: anchor.y, top: anchor.y };
  const width = node.offsetWidth;
  const height = node.offsetHeight;
  let left = anchor instanceof Element ? rect.right - width : rect.left;
  let top = rect.bottom + 6;
  if (left < 8) left = 8;
  if (left + width > innerWidth - 8) left = innerWidth - width - 8;
  if (top + height > innerHeight - 8) top = Math.max(8, rect.top - height - 6);
  node.style.left = left + "px";
  node.style.top = top + "px";
  node.querySelector("button")?.focus();
  const close = (event) => {
    if (event.type === "keydown" && event.key !== "Escape") return;
    if (event.type === "pointerdown" && node.contains(event.target)) return;
    node.remove();
    document.removeEventListener("pointerdown", close, true);
    document.removeEventListener("keydown", close, true);
  };
  setTimeout(() => {
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", close, true);
  });
}

let dialogTurn = Promise.resolve();
function showDialog(build) {
  const opened = dialogTurn.then(() => new Promise((resolve) => {
    let settled = false;
    const finish = (value) => { if (!settled) { settled = true; resolve(value); } };
    const done = (value) => { finish(value); if (dialog.open) dialog.close(); };
    fill(dialog, el("div", { class: "dialog-body" }, build(done)));
    dialog.onclose = () => finish(undefined);
    dialog.showModal();
  }));
  // The next dialog opens only after this one is fully closed.
  dialogTurn = opened.then(() => new Promise((next) => setTimeout(next)));
  return opened;
}

function confirmDialog(title, text, accept = "Aceptar", danger = false) {
  return showDialog((done) => [
    el("h2", { text: title }),
    el("p", { class: "muted", text }),
    el("div", { class: "dialog-actions" },
      el("button", { class: "btn", type: "button", text: "Cancelar", onclick: () => done(false) }),
      el("button", { class: "btn " + (danger ? "btn-danger" : "btn-primary"), type: "button", text: accept, onclick: () => done(true) })),
  ]);
}

function promptDialog(title, value = "", placeholder = "") {
  return showDialog((done) => {
    const input = el("input", { class: "input", value, placeholder, maxlength: "64" });
    setTimeout(() => input.focus());
    input.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); done(input.value.trim()); } });
    return [el("h2", { text: title }), input, el("div", { class: "dialog-actions" },
      el("button", { class: "btn", type: "button", text: "Cancelar", onclick: () => done(null) }),
      el("button", { class: "btn btn-primary", type: "button", text: "Guardar", onclick: () => done(input.value.trim()) }))];
  });
}

/* =================================================================== */
/* API                                                                  */
const api = {
  async get(route, params = {}, signal) {
    const url = new URL("client/" + route, location.href);
    url.search = new URLSearchParams(params);
    return handle(await fetch(url, { signal }).catch(offline), params);
  },
  async post(route, body = {}) {
    if (Array.isArray(body.ids) && body.ids.length > 2000) {
      let result = null;
      for (let start = 0; start < body.ids.length; start += 2000) {
        result = await api.post(route, { ...body, ids: body.ids.slice(start, start + 2000) });
      }
      return result;
    }
    const url = new URL("client/" + route, location.href);
    return handle(await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }).catch(offline), body);
  },
};
function offline(error) {
  if (error.name === "AbortError") throw error;
  setEngine("error", "Conexión local interrumpida");
  throw new Error("Se perdió la conexión con Hondana. Vuelve a abrir la aplicación.");
}
async function handle(response, sent = {}) {
  let data = null;
  try { data = await response.json(); } catch { data = {}; }
  if (data?.code === "engine_unavailable") setEngine("error", "Suwayomi desconectado");
  if (!response.ok) {
    const error = Object.assign(new Error(data.error || "La solicitud falló."), { code: data.code, status: response.status });
    // Remember which site to open if the source asks for a Cloudflare check.
    if (data.code === "source_cloudflare") {
      if (sent.manga) error.verify = { manga: String(sent.manga) };
      else if (sent.chapter) error.verify = { chapter: String(sent.chapter) };
      else if (sent.source) error.verify = { source: String(sent.source) };
    }
    throw error;
  }
  return data;
}

/* The window opens the engine's own browser on the source's site; once closed, retry. */
const verifyWaiters = [];
async function openVerification(target, retry) {
  if (!window.chrome?.webview) { toast("La verificación solo está disponible en la ventana de Hondana.", true); return; }
  try {
    const { url } = await api.get("verify", target);
    window.chrome.webview.postMessage("open-webview:" + url);
    verifyWaiters.push(retry);
  } catch (error) { toast(error.message, true); }
}
function verifyButton(error, retry) {
  if (error?.code !== "source_cloudflare" || !error.verify) return null;
  return el("button", { class: "btn primary", type: "button", text: "Abrir verificación",
    onclick: () => openVerification(error.verify, retry) });
}
function setEngine(state, text) {
  const dot = document.getElementById("engine-dot");
  dot.dataset.state = state;
  dot.title = text;
  dot.setAttribute("aria-label", text);
}

/* =================================================================== */
/* Settings                                                             */
const DEFAULTS = {
  theme: "dark",
  libraryStyle: "compact",
  librarySize: "medium",
  libraryBadges: true,
  libraryContinue: true,
  librarySort: "title",
  librarySortDesc: false,
  libraryFilter: { unread: false, downloaded: false, started: false, completed: false },
  libraryCategory: null,
  updateOnStart: false,
  readerMode: "rtl",
  fit: "screen",
  doublePage: false,
  doubleOffset: true,
  cropBorders: false,
  cropBordersWebtoon: false,
  skipFiltered: true,
  tapLayout: "auto",
  background: "black",
  pageNumber: true,
  tapZones: true,
  autoHideMenu: true,
  deleteAfterRead: false,
  invertTaps: false,
  animate: true,
  preload: 4,
  webtoonWidth: 70,
  chapterSort: "source",
  chapterSortDesc: true,
  browseLangs: ["es", "en", "all"],
};
let settings = structuredClone(DEFAULTS);
// Settings live in the engine database: keep only known keys with the expected type and range.
function sanitizeSettings(stored) {
  const clean = structuredClone(DEFAULTS);
  if (!stored || typeof stored !== "object") return clean;
  for (const [key, fallback] of Object.entries(DEFAULTS)) {
    const value = stored[key];
    if (value === undefined) continue;
    if (key === "libraryFilter") {
      if (value && typeof value === "object") for (const flag of Object.keys(fallback)) if (typeof value[flag] === "boolean" || value[flag] === "exclude") clean.libraryFilter[flag] = value[flag];
    } else if (key === "browseLangs") {
      if (Array.isArray(value)) clean.browseLangs = value.filter((code) => typeof code === "string" && /^[A-Za-z-]{1,12}$/.test(code)).slice(0, 80);
    } else if (key === "libraryCategory") {
      if (value === null || Number.isInteger(value)) clean.libraryCategory = value;
    } else if (typeof fallback === "number") {
      if (Number.isFinite(value)) clean[key] = value;
    } else if (typeof value === typeof fallback) {
      clean[key] = value;
    }
  }
  clean.preload = Math.min(8, Math.max(1, Math.round(clean.preload)));
  clean.webtoonWidth = Math.min(100, Math.max(30, Math.round(clean.webtoonWidth)));
  return clean;
}
let saveTimer = 0;
function saveSettings(patch) {
  Object.assign(settings, patch);
  applyTheme();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => api.post("settings", { value: settings }).catch((error) => toast("No se guardaron los ajustes: " + error.message, true)), 400);
}
function applyTheme() {
  document.documentElement.dataset.theme = settings.theme === "light" ? "light" : "dark";
}

/* =================================================================== */
/* Shared state                                                         */
const state = {
  sources: null,
  library: null,
  extensions: null,
  sourceCache: new Map(),
  details: new Map(),
};

async function loadSources(force = false) {
  if (!state.sources || force) state.sources = await api.get("sources");
  return state.sources;
}
async function loadLibrary(force = false) {
  if (!state.library || force) state.library = await api.get("library");
  return state.library;
}
function sourceName(id) {
  return state.sources?.find((source) => source.id === String(id))?.name || "";
}

/* =================================================================== */
/* Router                                                               */
let routeToken = 0;
let cleanup = [];
function onLeave(fn) { cleanup.push(fn); }
const routes = {
  biblioteca: renderLibrary,
  novedades: renderUpdates,
  historial: renderHistory,
  explorar: renderExplore,
  fuente: renderSource,
  manga: renderManga,
  descargas: renderDownloads,
  mas: renderMore,
};

function navigate(path) {
  if (location.hash === "#/" + path) route();
  else location.hash = "#/" + path;
}

let navigation = 0;
function route() {
  navigation++;
  if (readerOpen()) closeReader(true);
  cleanup.forEach((fn) => fn());
  cleanup = [];
  document.querySelector(".menu")?.remove();
  const [name = "biblioteca", ...rest] = location.hash.replace(/^#\/?/, "").split("/");
  const handler = routes[name] || renderLibrary;
  const section = name === "fuente" ? "explorar" : name === "manga" ? mangaFrom : name;
  for (const link of document.querySelectorAll(".rail-item")) {
    if (link.dataset.section === section) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  const token = ++routeToken;
  const page = el("div", { class: "page" });
  fill(view, page);
  view.scrollTop = 0;
  handler(page, rest.map(decodeURIComponent), () => token === routeToken);
}

function loading() { return el("div", { class: "center" }, el("div", { class: "spinner", role: "status", "aria-label": "Cargando" })); }
function empty(face, text, ...actions) { return el("div", { class: "empty" }, el("div", { class: "face", text: face }), el("p", { text }), actions); }
function errorBox(error, retry) {
  return el("div", { class: "empty" }, el("div", { class: "face", text: "(・_・;)" }), el("p", { text: error.message }),
    el("div", { class: "actions" }, verifyButton(error, retry),
      retry ? el("button", { class: "btn", type: "button", text: "Reintentar", onclick: retry }) : null));
}
function topbar(title, ...actions) {
  return el("header", { class: "topbar" }, title instanceof Node ? title : el("h1", { text: title }), actions);
}
function iconButton(name, label, onclick, props = {}) {
  return el("button", { class: "icon-btn", type: "button", "aria-label": label, title: label, onclick, ...props }, icon(name));
}
function searchBox(placeholder, value, oninput, onenter) {
  const input = el("input", { type: "search", placeholder, value: value || "", "aria-label": placeholder });
  if (oninput) input.addEventListener("input", () => oninput(input.value));
  if (onenter) input.addEventListener("keydown", (event) => { if (event.key === "Enter") onenter(input.value.trim()); });
  return el("label", { class: "search" }, icon("search"), input);
}

/* =================================================================== */
/* Library                                                              */
const STATUS = {
  ONGOING: "En curso", COMPLETED: "Completado", LICENSED: "Licenciado", PUBLISHING_FINISHED: "Publicación terminada",
  CANCELLED: "Cancelado", ON_HIATUS: "En pausa", UNKNOWN: "Estado desconocido",
};
const SORTS = {
  title: "Alfabético", lastRead: "Última lectura", lastUpdate: "Último capítulo nuevo",
  unread: "Capítulos sin leer", total: "Total de capítulos", added: "Fecha de adición",
};

async function renderLibrary(page, _args, alive) {
  let query = "";
  const grid = el("div", { class: "grid" });
  const tabs = el("div", { class: "tabs", role: "tablist" });
  let updateScope = null;
  const updateButton = iconButton("refresh", "Actualizar biblioteca", () => runLibraryUpdate(updateButton, updateScope));
  page.append(
    topbar("Biblioteca",
      searchBox("Buscar en la biblioteca", "", (value) => { query = value.trim().toLocaleLowerCase(); draw(); }),
      iconButton("filter", "Filtrar y ordenar", (event) => libraryOptions(event.currentTarget, draw)),
      iconButton("grid", "Visualización", (event) => libraryDisplay(event.currentTarget, draw)),
      updateButton),
    tabs, grid);
  grid.replaceWith(loading());
  let data;
  try {
    [data] = await Promise.all([loadLibrary(true), loadSources().catch(() => [])]);
  } catch (error) {
    page.querySelector(".center")?.replaceWith(errorBox(error, () => route()));
    return;
  }
  if (!alive()) return;
  page.querySelector(".center")?.replaceWith(grid);

  function draw() {
    stopGridWatch();
    const { categories, mangas } = data;
    const used = new Set(mangas.flatMap((manga) => manga.categories.length ? manga.categories : [0]));
    const visible = categories.filter((category) => category.id !== 0 || used.has(0) || categories.length === 1);
    const showTabs = visible.length > 1;
    let current = settings.libraryCategory;
    if (!visible.some((category) => category.id === current)) current = visible[0]?.id ?? 0;
    // With several tabs, the button updates the open category only, as in Mihon.
    const open = visible.find((category) => category.id === current);
    updateScope = visible.length > 1 && open ? { id: current, name: current === 0 ? "Predeterminada" : open.name } : null;
    updateButton.title = updateScope ? "Actualizar «" + updateScope.name + "»" : "Actualizar biblioteca";
    const inCategory = (manga, id) => (manga.categories.length ? manga.categories : [0]).includes(id);
    const f = settings.libraryFilter;
    const matches = (manga) => (!query || manga.title.toLocaleLowerCase().includes(query) || manga.author.toLocaleLowerCase().includes(query))
      && tri(f.unread, manga.unread > 0) && tri(f.downloaded, manga.downloaded > 0)
      && tri(f.started, manga.lastReadAt > 0) && tri(f.completed, manga.status === "COMPLETED");
    tabs.hidden = !showTabs;
    fill(tabs, ...visible.map((category) => {
      const count = mangas.filter((manga) => inCategory(manga, category.id) && matches(manga)).length;
      return el("button", {
        type: "button", class: "chip", role: "tab", "aria-selected": String(category.id === current),
        onclick: () => { saveSettings({ libraryCategory: category.id }); draw(); },
      }, el("span", { text: category.id === 0 ? "Predeterminada" : category.name }), el("span", { class: "count", text: String(count) }));
    }));
    const rows = mangas.filter((manga) => (!showTabs || inCategory(manga, current)) && matches(manga));
    const key = {
      title: (manga) => manga.title.toLocaleLowerCase(),
      lastRead: (manga) => manga.lastReadAt, lastUpdate: (manga) => manga.lastFetchedAt,
      unread: (manga) => manga.unread, total: (manga) => manga.total, added: (manga) => manga.inLibraryAt,
    }[settings.librarySort] || ((manga) => manga.title);
    rows.sort((a, b) => {
      const x = key(a); const y = key(b);
      const result = typeof x === "string" ? x.localeCompare(y, "es") : x - y;
      return settings.librarySortDesc ? -result : result;
    });
    grid.dataset.style = settings.libraryStyle;
    grid.dataset.size = settings.librarySize;
    if (!mangas.length) {
      fill(grid, empty("(´･ω･`)", "Tu biblioteca está vacía. Busca títulos en Explorar y añádelos con el corazón.",
        el("button", { class: "btn btn-primary", type: "button", text: "Ir a Explorar", onclick: () => navigate("explorar") })));
      grid.style.display = "block";
      return;
    }
    grid.style.display = "";
    if (!rows.length) {
      fill(grid, empty("(・・ )?", query ? "Ningún título coincide con la búsqueda." : "No hay títulos con estos filtros."));
      grid.style.display = "block";
      return;
    }
    // Big libraries are drawn in blocks as the user scrolls, so opening the tab stays quick.
    const block = 120;
    let shown = Math.min(rows.length, Math.max(block, grid.childElementCount));
    fill(grid, ...rows.slice(0, shown).map((manga, index) => libraryCard(manga, index)));
    const sentinel = el("div", { class: "grid-sentinel" });
    if (shown < rows.length) {
      grid.after(sentinel);
      const watcher = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        const end = Math.min(rows.length, shown + block);
        grid.append(...rows.slice(shown, end).map((manga, index) => libraryCard(manga, shown + index)));
        shown = end;
        if (shown >= rows.length) { watcher.disconnect(); sentinel.remove(); }
      }, { rootMargin: "800px" });
      watcher.observe(sentinel);
      stopGridWatch = () => { watcher.disconnect(); sentinel.remove(); };
    }
  }
  let stopGridWatch = () => {};
  onLeave(() => stopGridWatch());

  function libraryCard(manga, index) {
    const badges = settings.libraryBadges ? el("div", { class: "badges" },
      manga.downloaded ? el("span", { class: "badge-dl", text: String(manga.downloaded) }) : null,
      manga.unread ? el("span", { class: "badge-unread", text: String(manga.unread) }) : null) : null;
    const card = el("button", {
      type: "button", class: "card", title: manga.title,
      onclick: () => openManga(manga.id, "biblioteca"),
      oncontextmenu: (event) => { event.preventDefault(); mangaContext({ x: event.clientX, y: event.clientY }, manga, () => refresh()); },
    }, coverImage(manga.cover, manga.title, index < 12), badges, el("span", { class: "card-title", text: manga.title }));
    if (settings.libraryContinue && manga.unread) {
      const go = el("span", { class: "continue", role: "button", tabindex: "0", title: "Continuar leyendo", "aria-label": "Continuar " + manga.title,
        onclick: (event) => { event.stopPropagation(); continueReading(manga.id, refresh); },
        onkeydown: (event) => { if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); continueReading(manga.id, refresh); } } }, icon("play"));
      card.querySelector(".cover").append(go);
    }
    return card;
  }

  async function refresh() {
    try { data = await loadLibrary(true); if (alive()) draw(); } catch (error) { toast(error.message, true); }
  }
  draw();
  if (settings.updateOnStart && !renderLibrary.started) {
    renderLibrary.started = true;
    runLibraryUpdate(updateButton);
  }
  renderLibrary.refresh = refresh;
  onLeave(() => { renderLibrary.refresh = null; });
}

// Library filters have three states, as in Mihon: off, only these, all but these.
function tri(state, matches) { return !state || (state === "exclude" ? !matches : matches); }

function libraryOptions(anchor, redraw) {
  const f = settings.libraryFilter;
  const toggleFilter = (key) => {
    const next = !f[key] ? true : f[key] === true ? "exclude" : false;
    saveSettings({ libraryFilter: { ...f, [key]: next } });
    redraw();
  };
  menu(anchor, [
    { label: "Filtrar (clic: incluir · excluir · quitar)" },
    { text: "Sin leer", checked: f.unread, action: () => toggleFilter("unread") },
    { text: "Descargados", checked: f.downloaded, action: () => toggleFilter("downloaded") },
    { text: "Empezados", checked: f.started, action: () => toggleFilter("started") },
    { text: "Completados", checked: f.completed, action: () => toggleFilter("completed") },
    "-",
    { label: "Ordenar" },
    ...Object.entries(SORTS).map(([value, text]) => ({
      text: text + (settings.librarySort === value ? (settings.librarySortDesc ? "  ↓" : "  ↑") : ""), checked: settings.librarySort === value,
      action: () => { saveSettings(settings.librarySort === value ? { librarySortDesc: !settings.librarySortDesc } : { librarySort: value, librarySortDesc: value !== "title" }); redraw(); },
    })),
  ]);
}

function libraryDisplay(anchor, redraw) {
  const set = (patch) => { saveSettings(patch); redraw(); };
  menu(anchor, [
    { label: "Estilo" },
    { text: "Cuadrícula compacta", checked: settings.libraryStyle === "compact", action: () => set({ libraryStyle: "compact" }) },
    { text: "Cuadrícula cómoda", checked: settings.libraryStyle === "comfortable", action: () => set({ libraryStyle: "comfortable" }) },
    "-",
    { label: "Tamaño" },
    { text: "Pequeño", checked: settings.librarySize === "small", action: () => set({ librarySize: "small" }) },
    { text: "Mediano", checked: settings.librarySize === "medium", action: () => set({ librarySize: "medium" }) },
    { text: "Grande", checked: settings.librarySize === "large", action: () => set({ librarySize: "large" }) },
    "-",
    { text: "Insignias de capítulos", checked: settings.libraryBadges, action: () => set({ libraryBadges: !settings.libraryBadges }) },
    { text: "Botón continuar", checked: settings.libraryContinue, action: () => set({ libraryContinue: !settings.libraryContinue }) },
  ]);
}

let updatePoll = 0;
async function runLibraryUpdate(button, scope = null) {
  try {
    if (button) button.disabled = true;
    let status = await api.post("update-library", scope ? { category: scope.id } : {});
    toast(scope ? "Actualizando «" + scope.name + "»…" : "Actualizando la biblioteca…");
    clearInterval(updatePoll);
    updatePoll = setInterval(async () => {
      try {
        status = await api.get("update-status");
        if (button?.isConnected) button.title = status.running ? "Actualizando " + status.finished + " / " + status.total : "Actualizar biblioteca";
        if (!status.running) {
          clearInterval(updatePoll);
          if (button?.isConnected) button.disabled = false;
          toast("Biblioteca actualizada.");
          renderLibrary.refresh?.();
          refreshBadges();
          if (location.hash.startsWith("#/novedades")) route();
        }
      } catch (error) {
        clearInterval(updatePoll);
        if (button?.isConnected) button.disabled = false;
      }
    }, 1500);
  } catch (error) {
    if (button) button.disabled = false;
    toast(error.message, true);
  }
}

function mangaContext(point, manga, after) {
  menu(point, [
    { text: "Abrir ficha", icon: "info", action: () => openManga(manga.id, "biblioteca") },
    manga.unread ? { text: "Continuar leyendo", icon: "play", action: () => continueReading(manga.id, after) } : null,
    { text: "Marcar todo como leído", icon: "checkAll", action: async () => {
      const details = await api.get("manga", { manga: manga.id });
      const ids = details.chapters.filter((chapter) => !chapter.read).map((chapter) => chapter.id);
      if (ids.length) await api.post("chapters", { ids, read: true });
      after?.();
    } },
    { text: "Categorías…", icon: "label", action: async () => { await chooseCategories(manga.id, manga.categories); after?.(); } },
    "-",
    { text: "Quitar de la biblioteca", icon: "trash", action: async () => {
      await api.post("library", { manga: manga.id, inLibrary: false });
      toast("Se quitó «" + manga.title + "» de la biblioteca.");
      after?.();
    } },
  ]);
}

async function chooseCategories(mangaId, current) {
  const library = await loadLibrary(true);
  const categories = library.categories.filter((category) => category.id !== 0);
  if (!categories.length) {
    const name = await promptDialog("Crear una categoría", "", "Por ejemplo: Leyendo");
    if (!name) return null;
    await api.post("category", { action: "create", name });
    return chooseCategories(mangaId, current);
  }
  const chosen = await showDialog((done) => {
    const boxes = categories.map((category) => {
      const input = el("input", { type: "checkbox", value: String(category.id) });
      input.checked = current.includes(category.id);
      return { input, row: el("label", {}, input, el("span", { text: category.name })) };
    });
    return [
      el("h2", { text: "Categorías" }),
      el("div", { class: "dialog-list" }, boxes.map((box) => box.row)),
      el("div", { class: "dialog-actions" },
        el("button", { class: "btn", type: "button", text: "Nueva…", onclick: async () => {
          done(null);
          const name = await promptDialog("Nueva categoría");
          if (name) { await api.post("category", { action: "create", name }); chooseCategories(mangaId, current); }
        } }),
        el("span", { class: "spacer" }),
        el("button", { class: "btn", type: "button", text: "Cancelar", onclick: () => done(null) }),
        el("button", { class: "btn btn-primary", type: "button", text: "Aceptar", onclick: () => done(boxes.filter((box) => box.input.checked).map((box) => Number(box.input.value))) })),
    ];
  });
  if (!chosen) return null;
  await api.post("manga-categories", { manga: mangaId, categories: chosen });
  toast("Categorías actualizadas.");
  return chosen;
}

/* =================================================================== */
/* Reading                                                              */
function pickContinue(chapters) {
  const ordered = chapters.slice().sort((a, b) => a.sourceOrder - b.sourceOrder);
  const started = ordered.filter((chapter) => !chapter.read && chapter.lastPageRead > 0)
    .sort((a, b) => b.lastReadAt - a.lastReadAt)[0];
  return started || ordered.find((chapter) => !chapter.read) || null;
}

async function continueReading(mangaId, after) {
  const asked = navigation;
  try {
    const details = await api.get("manga", { manga: mangaId });
    if (asked !== navigation) return;
    const chapter = pickContinue(details.chapters);
    if (!chapter) { toast("No quedan capítulos sin leer."); return; }
    startReader(details, chapter.id, after);
  } catch (error) {
    toast(error.message, true);
  }
}

/* The same chapter imported twice ("Capitulo 5" / "Capítulo 5") or uploaded twice by a source.
   Keep the copy with progress, else the downloaded one, else the first. */
function chapterKey(chapter) {
  const name = String(chapter.name || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
  return chapter.number >= 0 ? name + "|" + chapter.number : null;
}
function hiddenDuplicates(chapters) {
  const best = new Map();
  const score = (c) => (c.read ? 8 : 0) + (c.lastPageRead > 0 ? 4 : 0) + (c.downloaded ? 2 : 0) + (c.bookmarked ? 1 : 0);
  for (const chapter of chapters) {
    const key = chapterKey(chapter);
    if (!key) continue;
    const kept = best.get(key);
    if (!kept || score(chapter) > score(kept) || (score(chapter) === score(kept) && chapter.sourceOrder < kept.sourceOrder)) best.set(key, chapter);
  }
  return new Set(chapters.filter((c) => { const key = chapterKey(c); return key && best.get(key) !== c; }).map((c) => c.id));
}
// The chapter list's filters, shared by the list and by the reader's chapter sequence.
function chapterPasses(c, prefs) {
  return (!prefs.filter || prefs.filter === "all" || (prefs.filter === "unread" ? !c.read : c.read))
    && (!prefs.downloaded || c.downloaded) && (!prefs.bookmarked || c.bookmarked);
}

// Chapters the reader moves through: repeated ones are hidden and, like Mihon's "Skip filtered
// chapters", those the list's filters leave out are skipped. The chapter being opened always stays.
function readerChapters(details, keepId) {
  let prefs = {};
  try { prefs = JSON.parse(details.meta?.["yomu.capitulos"] || "{}"); } catch { prefs = {}; }
  if (!prefs || typeof prefs !== "object") prefs = {};
  const hidden = prefs.duplicates === false ? new Set() : hiddenDuplicates(details.chapters);
  const skip = settings.skipFiltered !== false;
  return details.chapters.filter((c) => c.id === keepId || (!hidden.has(c.id) && (!skip || chapterPasses(c, prefs))));
}

function startReader(details, chapterId, after) {
  let meta = {};
  try { meta = JSON.parse(details.meta?.["yomu.lector"] || "{}"); } catch { meta = {}; }
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) meta = {};
  const chapters = readerChapters(details, chapterId);
  // yomu.lector holds this title's reader choices: {mode, ajustes} (ajustes only when it has its own).
  const saveMeta = (patch) => {
    meta = { ...meta, ...patch };
    if (!meta.ajustes) delete meta.ajustes;
    const value = JSON.stringify(meta);
    details.meta = { ...(details.meta || {}), "yomu.lector": value };
    api.post("manga-meta", { manga: details.id, key: "yomu.lector", value }).catch((error) => toast(error.message, true));
  };
  openReader({
    api, manga: details, chapters: chapters.some((c) => c.id === chapterId) ? chapters : details.chapters, chapterId,
    settings: { ...settings }, mode: meta.mode, own: meta.ajustes,
    toast, verifyButton,
    onSettings: (patch) => saveSettings(patch),
    onMode: (mode) => saveMeta({ mode }),
    onOwn: (ajustes) => saveMeta({ ajustes }),
    onClose: ({ changed }) => {
      state.library = null;
      if (changed) refreshBadges();
      after?.(changed);
    },
  });
}

/* =================================================================== */
/* Manga details                                                        */
let mangaFrom = "biblioteca";
function openManga(id, from) {
  mangaFrom = (from || "biblioteca").split("/")[0];
  location.hash = "#/manga/" + id;
}

async function renderManga(page, [rawId], alive, refresh = false) {
  const id = Number(rawId);
  const holder = el("div", { class: "details" }, loading());
  page.append(holder);
  let data;
  try {
    data = await api.get("manga", { manga: id, ...(refresh ? { refresh: 1 } : {}) });
  } catch (error) {
    if (alive()) fill(holder, topbar(el("span", {}), iconButton("back", "Volver", () => history.back())), errorBox(error, () => route()));
    return;
  }
  if (!alive()) return;
  state.details.set(id, data);
  if (data.warning) toast(data.warning, true);
  let prefs = { filter: "all", downloaded: false, bookmarked: false, duplicates: true, sort: settings.chapterSort, desc: settings.chapterSortDesc };
  try { prefs = { ...prefs, ...JSON.parse(data.meta?.["yomu.capitulos"] || "{}") }; } catch { /* keep defaults */ }
  const selection = new Set();
  let anchorIndex = -1;
  let visibleChapters = [];
  let queue = new Map();
  let pollTimer = 0;
  onLeave(() => clearTimeout(pollTimer));

  const listNode = el("div", { class: "list", role: "listbox", "aria-multiselectable": "true", "aria-label": "Capítulos" });
  const headNode = el("div");
  const fab = el("button", { class: "fab", type: "button" });
  onLeave(() => fab.remove());
  const coverInput = el("input", { type: "file", hidden: true, accept: "image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp",
    onchange: () => changeCover(coverInput) });
  page.append(coverInput);

  async function changeCover(input) {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { toast("La imagen debe pesar menos de 8 MB.", true); return; }
    try {
      const url = new URL("client/custom-cover", location.href);
      url.searchParams.set("manga", String(id));
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "No se pudo cambiar la portada.");
      Object.assign(data, result);
      state.library = null;
      if (alive()) drawHero();
      toast("Portada cambiada.");
    } catch (error) { toast(error.message, true); }
  }

  async function resetCover() {
    try {
      Object.assign(data, await api.post("cover-reset", { manga: id }));
      state.library = null;
      if (alive()) drawHero();
      toast("Portada original restaurada.");
    } catch (error) { toast(error.message, true); }
  }

  function hero() {
    const synopsis = el("p", { class: "synopsis clamped", text: data.description || "Sin descripción." });
    const more = data.description && data.description.length > 220
      ? el("button", { class: "more-link", type: "button", text: "Mostrar más", onclick: (event) => {
        const open = synopsis.classList.toggle("clamped");
        event.currentTarget.textContent = open ? "Mostrar más" : "Mostrar menos";
      } }) : null;
    const libButton = el("button", {
      class: "btn " + (data.inLibrary ? "btn-tonal" : ""), type: "button",
      onclick: async () => {
        try {
          await api.post("library", { manga: id, inLibrary: !data.inLibrary });
          data.inLibrary = !data.inLibrary;
          state.library = null;
          toast(data.inLibrary ? "Añadido a la biblioteca." : "Quitado de la biblioteca.");
          if (data.inLibrary) {
            const library = await loadLibrary(true);
            if (library.categories.some((category) => category.id !== 0)) await chooseCategories(id, data.categories);
          }
          drawHero();
        } catch (error) { toast(error.message, true); }
      },
    }, icon(data.inLibrary ? "heartFill" : "heart"), el("span", { text: data.inLibrary ? "En biblioteca" : "Añadir a biblioteca" }));
    const node = el("section", { class: "hero" },
      el("div", { class: "hero-bg", style: data.cover ? "background-image:url('" + data.cover + "')" : "" }),
      el("div", { class: "hero-top" },
        iconButton("back", "Volver", () => history.length > 1 ? history.back() : navigate("biblioteca")),
        el("span", { class: "spacer" }),
        iconButton("refresh", "Actualizar desde la fuente", () => renderMangaRefresh()),
        iconButton("more", "Más opciones", (event) => menu(event.currentTarget, [
          { text: "Categorías…", icon: "label", action: async () => { const chosen = await chooseCategories(id, data.categories); if (chosen) data.categories = chosen; } },
          { text: "Marcar todo como leído", icon: "checkAll", action: () => markChapters(data.chapters.filter((c) => !c.read), { read: true }) },
          { text: "Marcar todo como no leído", icon: "check", action: () => markChapters(data.chapters.filter((c) => c.read || c.lastPageRead), { read: false, lastPageRead: 0 }) },
          { text: "Descargar no leídos", icon: "download", action: () => download(data.chapters.filter((c) => !c.read && !c.downloaded)) },
          { text: "Descargar todo", icon: "download", action: () => download(data.chapters.filter((c) => !c.downloaded)) },
          { text: "Exportar serie a una carpeta…", icon: "folder", action: () => exportChapters(data.chapters, data.title) },
          { text: "Cambiar portada…", icon: "edit", action: () => coverInput.click() },
          data.customCover ? { text: "Restaurar portada original", icon: "refresh", action: () => resetCover() } : null,
        ].filter(Boolean)))),
      el("div", { class: "hero-body" },
        el("div", { class: "hero-cover" }, data.cover ? el("img", { src: data.cover, alt: "Portada de " + data.title }) : null),
        el("div", {},
          el("h1", { text: data.title }),
          el("div", { class: "meta-line" },
            data.author ? el("span", {}, icon("user"), data.author + (data.artist && data.artist !== data.author ? " · " + data.artist : "")) : null,
            el("span", {}, icon("status"), STATUS[data.status] || data.status),
            el("span", {}, icon("source"), data.sourceId === "0" ? "Archivos locales" : data.source || sourceName(data.sourceId) || "Fuente desconocida")),
          el("div", { class: "hero-actions" }, libButton,
            el("button", { class: "btn", type: "button", onclick: async () => { const chosen = await chooseCategories(id, data.categories); if (chosen) data.categories = chosen; } }, icon("label"), el("span", { text: "Categorías" }))))),
      synopsis, more,
      data.genre.length ? el("div", { class: "chips genres" }, data.genre.map((genre) => el("span", { class: "chip", text: genre }))) : null);
    return node;
  }

  function drawHero() {
    holder.querySelector(".hero")?.replaceWith(hero());
  }

  async function renderMangaRefresh() {
    toast("Buscando capítulos nuevos…");
    try {
      data = await api.get("manga", { manga: id, refresh: 1 });
      if (!alive()) return;
      drawHero();
      drawChapters();
      toast("Ficha actualizada.");
    } catch (error) {
      toast(error.message, true);
    }
  }

  function savePrefs() {
    data.meta = { ...(data.meta || {}), "yomu.capitulos": JSON.stringify(prefs) };
    api.post("manga-meta", { manga: id, key: "yomu.capitulos", value: JSON.stringify(prefs) }).catch(() => {});
  }

  function chapterFilterMenu(anchor) {
    const set = (patch) => { Object.assign(prefs, patch); savePrefs(); drawChapters(); };
    const repeats = hiddenDuplicates(data.chapters).size;
    menu(anchor, [
      { label: "Filtrar" },
      { text: "Todos", checked: prefs.filter === "all", action: () => set({ filter: "all" }) },
      { text: "Sin leer", checked: prefs.filter === "unread", action: () => set({ filter: "unread" }) },
      { text: "Leídos", checked: prefs.filter === "read", action: () => set({ filter: "read" }) },
      { text: "Solo descargados", checked: prefs.downloaded, action: () => set({ downloaded: !prefs.downloaded }) },
      { text: "Solo con marcador", checked: prefs.bookmarked, action: () => set({ bookmarked: !prefs.bookmarked }) },
      { text: "Ocultar repetidos" + (repeats ? " (" + repeats + ")" : ""), checked: prefs.duplicates !== false,
        action: () => set({ duplicates: prefs.duplicates === false }) },
      "-",
      { label: "Ordenar" },
      ...Object.entries({ source: "Por fuente", number: "Por número", date: "Por fecha de subida" }).map(([value, text]) => ({
        text: text + (prefs.sort === value ? (prefs.desc ? "  ↓" : "  ↑") : ""), checked: prefs.sort === value,
        action: () => set(prefs.sort === value ? { desc: !prefs.desc } : { sort: value }),
      })),
    ]);
  }

  function chapterRow(chapter, index) {
    const queued = queue.get(chapter.id);
    let dlState = chapter.downloaded ? "done" : queued ? (queued.state === "DOWNLOADING" ? "downloading" : queued.state === "ERROR" ? "error" : "queued") : "none";
    const dl = el("button", {
      class: "dl-state", type: "button", dataset: { state: dlState },
      title: { done: "Descargado · clic para borrar", downloading: "Descargando", queued: "En cola · clic para cancelar", error: "Error · clic para reintentar", none: "Descargar" }[dlState],
      onclick: async (event) => {
        event.stopPropagation();
        try {
          if (dlState === "done") {
            if (await confirmDialog("Borrar descarga", "Se borrarán las páginas descargadas de «" + chapter.name + "». El capítulo sigue en la biblioteca.", "Borrar", true)) {
              await api.post("delete-downloads", { ids: [chapter.id] });
              chapter.downloaded = false;
              drawChapters();
            }
          } else if (dlState === "queued" || dlState === "downloading") {
            await api.post("queue", { action: "remove", ids: [chapter.id] });
            queue.delete(chapter.id);
            drawChapters();
          } else {
            await download([chapter]);
          }
        } catch (error) { toast(error.message, true); }
      },
    }, dlState === "downloading" ? el("span", { class: "dl-ring", style: "--p:" + (queued?.progress || 0) })
      : icon(dlState === "done" ? "check" : dlState === "queued" ? "status" : "download"));
    const sub = [];
    if (chapter.uploadDate) sub.push(shortDate(chapter.uploadDate));
    if (chapter.scanlator) sub.push(chapter.scanlator);
    const progress = !chapter.read && chapter.lastPageRead > 0
      ? el("span", { class: "ch-progress", text: "Página " + (chapter.lastPageRead + 1) }) : null;
    const row = el("div", {
      class: "chapter" + (chapter.read ? " read" : ""), role: "option", tabindex: "0",
      "aria-selected": String(selection.has(chapter.id)),
      onclick: (event) => chapterClick(event, chapter, index),
      onkeydown: (event) => { if (event.key === "Enter") chapterClick(event, chapter, index); if (event.key === " ") { event.preventDefault(); toggleSelect(chapter, index, event.shiftKey); } },
      oncontextmenu: (event) => { event.preventDefault(); chapterContext({ x: event.clientX, y: event.clientY }, chapter); },
    },
    el("div", {},
      el("div", { class: "ch-name" }, chapter.bookmarked ? icon("bookmarkFill") : null, el("span", { text: chapter.name })),
      el("div", { class: "ch-sub" }, sub.map((text, i) => [i ? el("span", { text: "·" }) : null, el("span", { text })]), progress ? [sub.length ? el("span", { text: "·" }) : null, progress] : null)),
    data.sourceId === "0" ? null : dl);
    return row;
  }

  function chapterClick(event, chapter, index) {
    if (event.ctrlKey || event.shiftKey || selection.size) {
      toggleSelect(chapter, index, event.shiftKey);
      return;
    }
    startReader(data, chapter.id, async (changed) => {
      if (!alive()) return;
      if (changed) {
        try { data = await api.get("manga", { manga: id }); } catch { /* keep local */ }
        if (alive()) drawChapters();
      }
    });
  }

  function toggleSelect(chapter, index, range) {
    if (range && anchorIndex >= 0 && anchorIndex < visibleChapters.length) {
      const [from, to] = [Math.min(anchorIndex, index), Math.max(anchorIndex, index)];
      for (let i = from; i <= to; i++) if (visibleChapters[i]) selection.add(visibleChapters[i].id);
    } else if (selection.has(chapter.id)) {
      selection.delete(chapter.id);
    } else {
      selection.add(chapter.id);
    }
    anchorIndex = index;
    drawChapters();
  }

  function chapterContext(point, chapter) {
    const older = data.chapters.filter((c) => c.sourceOrder < chapter.sourceOrder && !c.read);
    menu(point, [
      chapter.read ? { text: "Marcar como no leído", icon: "check", action: () => markChapters([chapter], { read: false, lastPageRead: 0 }) }
        : { text: "Marcar como leído", icon: "check", action: () => markChapters([chapter], { read: true }) },
      older.length ? { text: "Marcar anteriores como leídos", icon: "checkAll", action: () => markChapters(older, { read: true }) } : null,
      { text: chapter.bookmarked ? "Quitar marcador" : "Añadir marcador", icon: "bookmark", action: () => markChapters([chapter], { bookmarked: !chapter.bookmarked }) },
      chapter.downloaded ? { text: "Borrar descarga", icon: "trash", action: () => deleteDownloads([chapter]) } : { text: "Descargar", icon: "download", action: () => download([chapter]) },
      "-",
      { text: "Seleccionar", icon: "check", action: () => { selection.add(chapter.id); drawChapters(); } },
    ]);
  }

  async function markChapters(chapters, patch) {
    if (!chapters.length) return;
    try {
      await api.post("chapters", { ids: chapters.map((c) => c.id), ...patch });
      for (const chapter of chapters) {
        if ("read" in patch) chapter.read = patch.read;
        if ("bookmarked" in patch) chapter.bookmarked = patch.bookmarked;
        if ("lastPageRead" in patch) chapter.lastPageRead = patch.lastPageRead;
      }
      selection.clear();
      state.library = null;
      refreshBadges();
      drawChapters();
    } catch (error) { toast(error.message, true); }
  }

  async function download(chapters) {
    const ids = chapters.filter((c) => !c.downloaded).map((c) => c.id);
    if (!ids.length) { toast("No hay capítulos para descargar."); return; }
    try {
      const status = await api.post("download", { ids });
      applyQueue(status);
      toast(ids.length === 1 ? "Capítulo en cola." : ids.length + " capítulos en cola.");
      selection.clear();
      drawChapters();
      poll();
    } catch (error) { toast(error.message, true); }
  }

  async function deleteDownloads(chapters) {
    const ids = chapters.filter((c) => c.downloaded).map((c) => c.id);
    if (!ids.length) return;
    if (!await confirmDialog("Borrar descargas", "Se borrarán las páginas descargadas de " + ids.length + (ids.length === 1 ? " capítulo." : " capítulos."), "Borrar", true)) return;
    try {
      await api.post("delete-downloads", { ids });
      for (const chapter of chapters) chapter.downloaded = false;
      selection.clear();
      drawChapters();
    } catch (error) { toast(error.message, true); }
  }

  function applyQueue(status) {
    const before = new Set(queue.keys());
    queue = new Map(status.queue.filter((item) => item.manga.id === id).map((item) => [item.chapter.id, item]));
    for (const chapterId of before) {
      if (!queue.has(chapterId)) {
        const chapter = data.chapters.find((c) => c.id === chapterId);
        if (chapter) chapter.downloaded = true;
      }
    }
    refreshQueueBadge(status);
  }

  async function poll() {
    clearTimeout(pollTimer);
    try {
      const status = await api.get("queue");
      if (!alive()) return;
      const had = queue.size;
      applyQueue(status);
      if (had || queue.size) drawChapters();
      if (queue.size) pollTimer = setTimeout(poll, 1500);
      else if (had) {
        data = await api.get("manga", { manga: id });
        if (alive()) drawChapters();
      }
    } catch { if (alive()) pollTimer = setTimeout(poll, 4000); }
  }

  function drawChapters() {
    const order = { source: (c) => c.sourceOrder, number: (c) => c.number, date: (c) => c.uploadDate }[prefs.sort] || ((c) => c.sourceOrder);
    const hidden = prefs.duplicates === false ? new Set() : hiddenDuplicates(data.chapters);
    visibleChapters = data.chapters.filter((c) => !hidden.has(c.id) && chapterPasses(c, prefs))
      .sort((a, b) => (order(a) - order(b)) * (prefs.desc ? -1 : 1));
    for (const chapterId of [...selection]) if (!data.chapters.some((c) => c.id === chapterId)) selection.delete(chapterId);
    const unread = data.chapters.filter((c) => !c.read).length;
    if (selection.size) {
      const chosen = data.chapters.filter((c) => selection.has(c.id));
      fill(headNode, el("div", { class: "selection-bar" },
        iconButton("close", "Cancelar selección", () => { selection.clear(); drawChapters(); }),
        el("strong", { text: selection.size + (selection.size === 1 ? " seleccionado" : " seleccionados") }),
        iconButton("checkAll", "Seleccionar todo", () => { visibleChapters.forEach((c) => selection.add(c.id)); drawChapters(); }),
        iconButton("check", "Marcar como leído", () => markChapters(chosen, { read: true })),
        iconButton("refresh", "Marcar como no leído", () => markChapters(chosen, { read: false, lastPageRead: 0 })),
        iconButton("bookmark", "Alternar marcador", () => markChapters(chosen, { bookmarked: !chosen.every((c) => c.bookmarked) })),
        iconButton("download", "Descargar", () => download(chosen)),
        iconButton("folder", "Exportar a una carpeta", () => exportChapters(chosen, data.title)),
        iconButton("trash", "Borrar descargas", () => deleteDownloads(chosen))));
    } else {
      fill(headNode, el("div", { class: "chapter-head" },
        el("h2", { text: data.chapters.length + (data.chapters.length === 1 ? " capítulo" : " capítulos") }),
        el("span", { class: "muted small", text: unread ? unread + " sin leer" : "Todo leído" }),
        iconButton("filter", "Filtrar y ordenar capítulos", (event) => chapterFilterMenu(event.currentTarget))));
    }
    fill(listNode, ...(visibleChapters.length ? visibleChapters.map(chapterRow)
      : [empty("(・・ )", data.chapters.length ? "Ningún capítulo coincide con el filtro." : "Esta fuente no devolvió capítulos.")]));
    const next = pickContinue(data.chapters);
    const started = data.chapters.some((c) => c.read || c.lastPageRead > 0);
    fab.hidden = !next || selection.size > 0;
    if (next) {
      fill(fab, icon("play"), el("span", { text: (started ? "Continuar · " : "Empezar · ") + next.name }));
      fab.onclick = () => chapterClick({}, next, -1);
    }
  }

  fill(holder, hero(), headNode, listNode);
  document.body.append(fab);
  drawChapters();
  poll();
  const keys = (event) => {
    if (readerOpen() || event.target.closest("input, textarea, dialog")) return;
    if (event.key === "Escape" && selection.size) { selection.clear(); drawChapters(); }
    if (event.key === "a" && event.ctrlKey) { event.preventDefault(); visibleChapters.forEach((c) => selection.add(c.id)); drawChapters(); }
  };
  document.addEventListener("keydown", keys);
  onLeave(() => document.removeEventListener("keydown", keys));
}

/* =================================================================== */
/* Updates                                                              */
async function renderUpdates(page, _args, alive) {
  const updateButton = iconButton("refresh", "Actualizar biblioteca", () => runLibraryUpdate(updateButton));
  page.append(topbar("Novedades", updateButton));
  const body = el("div", {}, loading());
  page.append(body);
  let rows, next;
  try { ({ rows, next } = await api.get("updates")); } catch (error) { fill(body, errorBox(error, () => route())); return; }
  if (!alive()) return;
  if (!rows.length) {
    fill(body, empty("(｡･ω･｡)", "No hay capítulos nuevos todavía. Actualiza la biblioteca para buscar novedades de tus títulos."));
    return;
  }
  localStorage.setItem("yomu.updatesSeen", String(Math.max(...rows.map((row) => row.fetchedAt))));
  refreshBadges();
  async function more(button) {
    button.disabled = true;
    try {
      const block = await api.get("updates", { start: next });
      if (!alive()) return;
      rows = rows.concat(block.rows);
      next = block.next;
      const top = document.scrollingElement.scrollTop;
      draw();
      document.scrollingElement.scrollTop = top;
    } catch (error) { button.disabled = false; toast(error.message, true); }
  }
  function draw() {
  const groups = groupBy(rows, (row) => dayLabel(row.fetchedAt));
  fill(body, ...groups.map(([label, items]) => [
    el("h2", { class: "list-section", text: label }),
    el("div", { class: "list" }, items.map((row) => chapterListRow(row, {
      sub: row.name,
      action: row.downloaded ? null : iconButton("download", "Descargar", async (event) => {
        event.stopPropagation();
        const button = event.currentTarget;
        button.disabled = true;
        try { await api.post("download", { ids: [row.id] }); toast("Capítulo en cola."); } catch (error) { button.disabled = false; toast(error.message, true); }
      }),
    }))),
  ]), next == null ? null : loadMore("Cargar novedades anteriores", more));
  }
  draw();
}

// A button that also clicks itself when it scrolls into view, so long lists keep flowing.
function loadMore(text, action) {
  const button = el("button", { class: "btn", type: "button", text, onclick: () => action(button) });
  const holder = el("div", { class: "load-more" }, button);
  const watcher = new IntersectionObserver((entries) => {
    if (!holder.isConnected) { watcher.disconnect(); return; }
    if (entries.some((entry) => entry.isIntersecting) && !button.disabled) { watcher.disconnect(); action(button); }
  }, { rootMargin: "400px" });
  requestAnimationFrame(() => { if (holder.isConnected) watcher.observe(holder); });
  return holder;
}

function chapterListRow(row, { sub, action, title, child = false }) {
  const open = async () => {
    const asked = navigation;
    try {
      const details = await api.get("manga", { manga: row.manga.id });
      if (asked !== navigation) return;
      startReader(details, row.id, () => route());
    } catch (error) { toast(error.message, true); }
  };
  // Child rows sit under a title group: no cover, indented.
  return el("div", { class: "row" + (child ? " row-child" : "") + (row.read ? " read" : ""), role: "button", tabindex: "0", onclick: open,
    onkeydown: (event) => { if (event.key === "Enter") open(); } },
  child ? null : el("button", { class: "thumb", type: "button", style: "padding:0;border:0", title: "Abrir ficha", onclick: (event) => { event.stopPropagation(); openManga(row.manga.id, location.hash.replace(/^#\//, "")); } },
    row.manga.cover ? el("img", { src: row.manga.cover, alt: "", loading: "lazy", onerror: (event) => event.target.remove() }) : null),
  el("div", {}, el("div", { class: "row-title", text: title || row.manga.title }), el("div", { class: "row-sub", text: sub })),
  el("div", { class: "row-actions" }, action));
}

function groupBy(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const label = key(row);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(row);
  }
  return [...groups.entries()];
}

/* =================================================================== */
/* History                                                              */
async function renderHistory(page, _args, alive) {
  let query = "";
  const body = el("div", {}, loading());
  page.append(topbar("Historial", searchBox("Buscar en el historial", "", (value) => { query = value.trim().toLocaleLowerCase(); draw(); })), body);
  let rows, more, limit = 60;
  try { ({ rows, more } = await api.get("history", { limit })); } catch (error) { fill(body, errorBox(error, () => route())); return; }
  if (!alive()) return;
  async function loadOlder(button) {
    button.disabled = true;
    try {
      const block = await api.get("history", { limit: limit + 60 });
      if (!alive()) return;
      limit += 60;
      ({ rows, more } = block);
      const top = document.scrollingElement.scrollTop;
      draw();
      document.scrollingElement.scrollTop = top;
    } catch (error) { button.disabled = false; toast(error.message, true); }
  }
  function draw() {
    const items = rows.filter((row) => !query || row.manga.title.toLocaleLowerCase().includes(query));
    const older = more ? loadMore(query ? "Buscar en lecturas anteriores" : "Cargar lecturas anteriores", loadOlder) : null;
    if (!items.length) {
      fill(body, empty("(´-ω-`)", rows.length ? "Ningún título coincide." : "Aún no has leído nada. Lo que leas aparecerá aquí."), older);
      return;
    }
    fill(body, ...groupBy(items, (row) => dayLabel(row.lastReadAt)).map(([label, group]) => [
      el("h2", { class: "list-section", text: label }),
      el("div", { class: "list" }, group.map((row) => {
        const time = toDate(row.lastReadAt);
        const pageText = row.read ? "Leído" : "Página " + (row.lastPageRead + 1);
        return chapterListRow({ ...row, read: false }, {
          sub: row.name + " · " + pageText + (time ? " · " + timeFormat.format(time) : ""),
          action: iconButton("play", "Continuar", async (event) => {
            event.stopPropagation();
            continueReading(row.manga.id, () => route());
          }),
        });
      })),
    ]), older);
  }
  draw();
}

/* =================================================================== */
/* Explore                                                              */
const LANGS = { all: "Multi", es: "Español", "es-419": "Español (Latam)", en: "Inglés", pt: "Portugués", "pt-BR": "Portugués (Brasil)", fr: "Francés", it: "Italiano", ja: "Japonés", ko: "Coreano", zh: "Chino", de: "Alemán", ru: "Ruso", id: "Indonesio", vi: "Vietnamita", tr: "Turco", ar: "Árabe", th: "Tailandés", pl: "Polaco", localsourcelang: "Local" };
const langName = (code) => LANGS[code] || code.toUpperCase();

async function renderExplore(page, [tab = "fuentes"], alive) {
  const tabs = el("div", { class: "tabs", role: "tablist" }, [["fuentes", "Fuentes"], ["extensiones", "Extensiones"], ["global", "Búsqueda global"]].map(([value, label]) =>
    el("button", { type: "button", class: "chip", role: "tab", "aria-selected": String(tab === value), text: label, onclick: () => navigate("explorar/" + value) })));
  const body = el("div", {}, loading());
  page.append(topbar("Explorar"), tabs, body);
  if (tab === "extensiones") return renderExtensions(body, alive);
  if (tab === "global") return renderGlobal(body, alive);
  let sources;
  try { sources = await loadSources(true); } catch (error) { fill(body, errorBox(error, () => route())); return; }
  if (!alive()) return;
  const local = sources.filter((source) => source.id === "0");
  const remote = sources.filter((source) => source.id !== "0").sort((a, b) => a.name.localeCompare(b.name, "es"));
  const fileInput = el("input", { type: "file", accept: ".cbz,.zip", hidden: true, onchange: () => importChapter(fileInput) });
  const folderInput = el("input", { type: "file", hidden: true, webkitdirectory: "", multiple: "", onchange: () => importSeries(folderInput) });
  // Like Mihon, only the languages the reader enabled are listed.
  const present = [...new Set(remote.map((source) => source.lang))].sort((a, b) => langName(a).localeCompare(langName(b), "es"));
  const langChips = el("div", { class: "chips", style: "margin:4px 0 6px" });
  const remoteNode = el("div");
  const langSummary = el("summary", { class: "list-section", style: "cursor:pointer" });
  const langBox = el("details", { class: "lang-box" }, langSummary, langChips);
  function drawRemote() {
    const langs = new Set(settings.browseLangs);
    const active = present.filter((code) => langs.has(code)).map(langName);
    langSummary.textContent = "Idiomas · " + (active.length ? active.join(", ") : "ninguno");
    fill(langChips, present.map((code) => el("button", { type: "button", class: "chip", "aria-pressed": String(langs.has(code)), text: langName(code), onclick: () => {
      if (langs.has(code)) langs.delete(code); else langs.add(code);
      saveSettings({ browseLangs: [...langs] });
      drawRemote();
    } })));
    const shown = remote.filter((source) => langs.has(source.lang));
    fill(remoteNode, shown.length ? groupBy(shown, (source) => langName(source.lang)).map(([label, group]) => [
      el("h2", { class: "list-section", text: label }), el("div", { class: "list" }, group.map((source) => sourceRow(source))),
    ]) : el("p", { class: "muted small", style: "padding:8px 12px", text: "Activa un idioma para ver sus fuentes." }));
  }
  fill(body,
    local.length ? [el("h2", { class: "list-section", text: "Local" }), el("div", { class: "list" }, local.map((source) => sourceRow(source,
      el("div", { class: "row-actions" },
        el("button", { class: "btn", type: "button", title: "Una carpeta con los capítulos de una serie", onclick: (event) => { event.stopPropagation(); folderInput.click(); } }, icon("import"), el("span", { text: "Importar carpeta" })),
        el("button", { class: "btn", type: "button", onclick: (event) => { event.stopPropagation(); fileInput.click(); } }, el("span", { text: "Importar CBZ" }))))), fileInput, folderInput)] : null,
    remote.length ? [langBox, remoteNode]
      : el("div", { class: "notice" }, "Aún no hay fuentes en línea. Instala una extensión desde la pestaña Extensiones. Cada extensión ejecuta código de terceros: instala solo las que conozcas y uses con contenidos autorizados."),
  );
  if (remote.length) drawRemote();
}

function sourceRow(source, action) {
  const initial = source.name.slice(0, 1).toUpperCase();
  return el("div", { class: "row source-row", role: "button", tabindex: "0", onclick: () => navigate("fuente/" + source.id),
    onkeydown: (event) => { if (event.key === "Enter") navigate("fuente/" + source.id); } },
  el("div", { class: "source-icon" }, source.icon ? el("img", { src: source.icon, alt: "", loading: "lazy", onerror: (event) => event.target.replaceWith(initial) }) : initial),
  el("div", {}, el("div", { class: "row-title", text: source.name }), el("div", { class: "row-sub", text: source.id === "0" ? "Capítulos CBZ importados en este equipo" : langName(source.lang) + (source.latest ? " · Populares y recientes" : " · Populares") })),
  el("div", { class: "row-actions" }, action || el("span", { class: "lang-tag", text: source.lang === "localsourcelang" ? "LOCAL" : source.lang })));
}

async function importChapter(input) {
  const file = input.files[0];
  input.value = "";
  if (!file) return;
  if (!file.size || file.size > 256 * 1024 * 1024) { toast("El archivo debe pesar entre 1 byte y 256 MB.", true); return; }
  toast("Importando «" + file.name + "»…");
  try {
    const url = new URL("client/import", location.href);
    url.searchParams.set("name", file.name);
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "No se pudo importar el capítulo.");
    toast("Capítulo importado en «" + data.title + "».");
    navigate("fuente/0/" + encodeURIComponent(data.title));
  } catch (error) {
    toast(error instanceof TypeError ? "Se perdió la conexión durante la importación." : error.message, true);
  }
}

// ----- export -------------------------------------------------------------
// The native window shows the folder dialog and hands the bridge the path; the page only ever
// sees an opaque token for it.
const folderRequests = new Map();
window.chrome?.webview?.addEventListener("message", (event) => {
  const reply = event.data;
  if (reply?.webviewClosed) {
    const waiting = verifyWaiters.splice(0);
    if (waiting.length) toast("Verificación cerrada. Reintentando…");
    waiting.forEach((retry) => retry?.());
    return;
  }
  const resolve = reply && folderRequests.get(reply.id);
  if (!resolve) return;
  folderRequests.delete(reply.id);
  resolve(reply.cancel ? null : reply);
});
function pickFolder(kind = "") {
  if (!window.chrome?.webview) { toast("Elegir carpeta solo funciona en la ventana de Hondana.", true); return Promise.resolve(null); }
  const id = Math.random().toString(36).slice(2, 12);
  return new Promise((resolve) => { folderRequests.set(id, resolve); window.chrome.webview.postMessage("pick-folder:" + id + (kind ? ":" + kind : "")); });
}

// Sends a file's bytes to a bridge route and returns its JSON answer.
async function upload(route, blob, params = {}) {
  const url = new URL("client/" + route, location.href);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: blob });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "La operación falló.");
  return result;
}

/* ----- backups ------------------------------------------------------------ */
const setting = (title, note, control) => el("label", { class: "setting" }, el("span", {}, el("strong", { text: title }), note ? el("small", { text: note }) : null), control);
const sizeText = (bytes) => bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB";

function backupSection(alive) {
  const node = el("div", {}, el("p", { class: "muted small", text: "Cargando respaldos…" }));
  const fileInput = el("input", { type: "file", hidden: true, accept: ".tachibk,application/octet-stream",
    onchange: async () => {
      const file = fileInput.files[0];
      fileInput.value = "";
      if (file) await restoreFlow(file.name, () => upload("backup-check", file), () => upload("backup-restore", file));
    } });

  async function restoreFlow(label, check, restore) {
    let report;
    try { report = await check(); } catch (error) { toast(error.message, true); return; }
    const missing = report.missingSources.length
      ? el("div", {}, el("p", { class: "small", text: "Faltan estas fuentes; sus títulos se restauran, pero no podrás leerlos hasta instalar la extensión:" }),
        el("ul", { class: "muted small import-errors" }, report.missingSources.slice(0, 30).map((name) => el("li", { text: name }))))
      : null;
    const go = await showDialog((close) => [el("h2", { text: "Restaurar respaldo" }),
      el("p", { text: "«" + label + "» se combinará con tu biblioteca actual: añade sus títulos y categorías y recupera el progreso, los marcadores y el historial." }),
      el("p", { class: "muted small", text: "Antes se guarda una copia de tu estado actual en la carpeta de respaldos, por si quieres volver atrás." }),
      missing,
      el("div", { class: "dialog-actions" },
        el("button", { class: "btn", type: "button", text: "Cancelar", onclick: () => close(false) }),
        el("button", { class: "btn btn-primary", type: "button", text: "Restaurar", onclick: () => close(true) }))]);
    if (!go) return;
    const label2 = el("span", { text: "Guardando copia de seguridad…" });
    const panel = el("div", { class: "toast import-progress" }, el("strong", { text: "Restaurando respaldo" }), label2);
    document.getElementById("toasts").append(panel);
    try {
      const started = await restore();
      let status = started.status || { state: "RESTORING_CATEGORIES", mangaProgress: 0, totalManga: 0 };
      for (let tries = 0; tries < 3600 && !["SUCCESS", "FAILURE", "IDLE"].includes(status.state); tries++) {
        label2.textContent = status.totalManga ? "Títulos: " + status.mangaProgress + " de " + status.totalManga : "Restaurando…";
        await new Promise((resolve) => setTimeout(resolve, 1000));
        try { status = await api.get("backup-status", { id: started.id }); } catch { /* keep polling */ }
      }
      panel.remove();
      if (status.state === "FAILURE") throw new Error("El motor no pudo restaurar el respaldo. Tu copia previa quedó en «" + started.safety + "».");
      state.library = null;
      toast("Respaldo restaurado. Recargando…");
      setTimeout(() => location.reload(), 1500);
    } catch (error) {
      panel.remove();
      toast(error.message, true);
    }
  }

  async function draw() {
    let listing, engine;
    try { [listing, engine] = await Promise.all([api.get("backups"), api.get("engine-settings")]); }
    catch (error) { if (alive()) fill(node, errorBox(error)); return; }
    if (!alive()) return;
    const select = (key, values) => {
      const control = el("select", { class: "input" }, Object.entries(values).map(([value, label]) => {
        const option = new Option(label, value);
        option.selected = Number(engine[key]) === Number(value);
        return option;
      }));
      control.addEventListener("change", async () => {
        try { engine = await api.post("engine-settings", { value: { [key]: Number(control.value) } }); }
        catch (error) { toast(error.message, true); }
      });
      return control;
    };
    const rows = listing.files.slice(0, 12).map((file) => el("div", { class: "row row-plain", style: "min-height:52px" },
      el("div", {}, el("div", { class: "row-title", text: file.safety ? "Copia antes de restaurar" : file.auto ? "Respaldo automático" : file.name }),
        el("div", { class: "row-sub", text: dateTimeText(file.modified) + " · " + sizeText(file.size) })),
      el("div", { class: "row-actions" }, el("button", { class: "btn", type: "button", text: "Restaurar",
        onclick: () => restoreFlow(file.name, () => api.post("backup-check-saved", { name: file.name }), () => api.post("backup-restore-saved", { name: file.name })) }))));
    fill(node,
      el("p", { class: "muted small", text: "El respaldo guarda biblioteca, categorías, capítulos leídos, marcadores, historial y ajustes, en el formato .tachibk. No incluye capítulos descargados ni archivos locales: para eso usa Exportar en la ficha de cada título." }),
      el("div", { class: "row-actions", style: "gap:8px;flex-wrap:wrap;margin:8px 0 14px" },
        el("button", { class: "btn btn-primary", type: "button", onclick: async (event) => {
          const button = event.currentTarget;
          const folder = await pickFolder("backup");
          if (!folder) return;
          button.disabled = true;
          try { const saved = await api.post("backup", { folder: folder.token }); toast("Respaldo guardado en «" + folder.name + "»: " + saved.name + " (" + sizeText(saved.size) + ")."); }
          catch (error) { toast(error.message, true); }
          button.disabled = false;
        } }, icon("download"), el("span", { text: "Crear respaldo ahora…" })),
        el("button", { class: "btn", type: "button", onclick: () => fileInput.click() }, icon("import"), el("span", { text: "Restaurar desde archivo…" })),
        el("button", { class: "btn", type: "button", onclick: () => window.chrome?.webview?.postMessage("open-backups") }, icon("folder"), el("span", { text: "Abrir carpeta de respaldos" }))),
      setting("Respaldo automático", "El motor guarda una copia en la carpeta de respaldos mientras Hondana está abierto.",
        select("backupInterval", { 0: "Nunca", 1: "Cada día", 2: "Cada 2 días", 3: "Cada 3 días", 7: "Cada semana" })),
      setting("Conservar respaldos automáticos", "Los más antiguos se borran solos.",
        select("backupTTL", { 7: "7 días", 14: "14 días", 30: "30 días", 60: "60 días", 90: "90 días" })),
      el("h3", { class: "small muted", style: "margin:14px 0 4px", text: listing.files.length ? "Respaldos guardados en esta PC" : "Aún no hay respaldos en la carpeta de respaldos." }),
      el("div", { class: "list" }, rows), fileInput);
  }
  draw();
  return node;
}

let exportPanel = null;
async function exportChapters(chapters, title) {
  if (!chapters.length) { toast("No hay capítulos para exportar.", true); return; }
  if (exportPanel) { toast("Ya hay una exportación en curso.", true); return; }
  const folder = await pickFolder();
  if (!folder) return;
  const ordered = chapters.slice().sort((a, b) => a.sourceOrder - b.sourceOrder);
  let status;
  try {
    status = await api.post("export", { chapters: ordered.map((c) => c.id), folder: folder.token });
  } catch (error) { toast(error.message, true); return; }
  const label = el("span", { text: "Preparando…" });
  const bar = el("progress", { max: String(status.total), value: "0" });
  exportPanel = el("div", { class: "toast import-progress" }, el("strong", { text: "Exportando «" + title + "» a «" + folder.name + "»" }), label, bar,
    el("button", { class: "btn", type: "button", text: "Cancelar", onclick: () => { api.post("export-cancel").catch(() => {}); label.textContent = "Cancelando…"; } }));
  document.getElementById("toasts").append(exportPanel);
  while (status.running) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    try { status = await api.get("export-status"); } catch { continue; }
    bar.value = status.done;
    label.textContent = status.done + " de " + status.total + (status.current ? " · " + status.current : "");
  }
  exportPanel.remove();
  exportPanel = null;
  const summary = status.written + " exportados" + (status.skipped ? ", " + status.skipped + " ya existían" : "")
    + (status.failed.length ? ", " + status.failed.length + " con error" : "") + (status.cancelled ? " (cancelado)" : "") + ".";
  if (status.failed.length) {
    await showDialog((close) => [el("h2", { text: "Exportación a «" + folder.name + "»" }), el("p", { text: summary }),
      el("ul", { class: "muted small import-errors" }, status.failed.slice(0, 50).map((line) => el("li", { text: line }))),
      el("div", { class: "dialog-actions" }, el("button", { class: "btn btn-primary", type: "button", text: "Aceptar", onclick: () => close(true) }))]);
  } else {
    toast("«" + folder.name + "»: " + summary);
  }
}

// A folder of chapter archives becomes one local series. Chapters upload one by one, so a
// large series never sits in memory, and repeating the import skips what is already there.
let seriesImport = null;
async function importSeries(input) {
  const files = [...input.files].filter((file) => /\.(cbz|zip)$/i.test(file.name) && !file.webkitRelativePath.split("/").slice(1, -1).length);
  const folder = input.files[0]?.webkitRelativePath.split("/")[0] || "";
  input.value = "";
  if (seriesImport) { toast("Ya hay una importación en curso.", true); return; }
  if (!files.length) { toast("La carpeta no tiene archivos CBZ o ZIP.", true); return; }
  files.sort((a, b) => a.name.localeCompare(b.name, "es", { numeric: true }));
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const series = (await promptDialog(files.length + " capítulos · " + (total / 1073741824).toFixed(1) + " GB. Nombre de la serie", folder.slice(0, 120)))?.trim();
  if (!series) return;
  const job = seriesImport = { cancelled: false };
  const label = el("span", { text: "Preparando…" });
  const bar = el("progress", { max: String(total), value: "0" });
  const panel = el("div", { class: "toast import-progress" }, el("strong", { text: "Importando «" + series + "»" }), label, bar,
    el("button", { class: "btn", type: "button", text: "Cancelar", onclick: () => { job.cancelled = true; label.textContent = "Cancelando al terminar el capítulo actual…"; } }));
  document.getElementById("toasts").append(panel);
  let done = 0, added = 0, skipped = 0, sent = 0;
  const failed = [];
  for (const file of files) {
    if (job.cancelled) break;
    label.textContent = (done + 1) + " de " + files.length + " · " + file.name;
    try {
      const url = new URL("client/import-series", location.href);
      url.searchParams.set("series", series);
      url.searchParams.set("name", file.name);
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "No se pudo importar.");
      if (data.skipped) skipped++; else added++;
    } catch (error) {
      failed.push(file.name + ": " + (error instanceof TypeError ? "se perdió la conexión" : error.message));
      if (error instanceof TypeError) break;
    }
    done++;
    sent += file.size;
    bar.value = sent;
  }
  seriesImport = null;
  panel.remove();
  const summary = added + " importados" + (skipped ? ", " + skipped + " ya estaban" : "") + (failed.length ? ", " + failed.length + " con error" : "") + (job.cancelled ? " (cancelado)" : "") + ".";
  if (failed.length) {
    await showDialog((close) => [el("h2", { text: "Importación de «" + series + "»" }), el("p", { text: summary }),
      el("ul", { class: "muted small import-errors" }, failed.slice(0, 50).map((line) => el("li", { text: line }))),
      el("div", { class: "dialog-actions" }, el("button", { class: "btn btn-primary", type: "button", text: "Aceptar", onclick: () => close(true) }))]);
  } else {
    toast("«" + series + "»: " + summary);
  }
  if (added || skipped) navigate("fuente/0/" + encodeURIComponent(series));
}

async function renderSource(page, [sourceId, initialQuery = ""], alive) {
  const sources = await loadSources().catch(() => []);
  const source = sources.find((item) => item.id === sourceId) || { id: sourceId, name: "Fuente", latest: false };
  const key = sourceId + "|" + initialQuery;
  let mode = initialQuery ? "search" : "popular";
  let query = initialQuery;
  let pageNumber = 0;
  let hasNext = true;
  let busy = false;
  const grid = el("div", { class: "grid", dataset: { style: "comfortable", size: settings.librarySize } });
  const sentinel = el("div", { class: "load-more" });
  const tabs = el("div", { class: "tabs" });
  page.append(
    topbar(el("h1", {}, el("span", { text: source.name })),
      iconButton("back", "Volver", () => navigate("explorar")),
      searchBox("Buscar en " + source.name, query, null, (value) => { if (value) { mode = "search"; query = value; reset(); } })),
    tabs, grid, sentinel);
  page.querySelector(".topbar h1").before(page.querySelector(".topbar .icon-btn"));

  function drawTabs() {
    fill(tabs, 
      el("button", { type: "button", class: "chip", "aria-selected": String(mode === "popular"), text: "Populares", onclick: () => { mode = "popular"; reset(); } }),
      source.latest ? el("button", { type: "button", class: "chip", "aria-selected": String(mode === "latest"), text: "Recientes", onclick: () => { mode = "latest"; reset(); } }) : null,
      mode === "search" ? el("button", { type: "button", class: "chip", "aria-selected": "true", text: "Búsqueda: " + query }) : null);
  }
  let generation = 0;
  let failed = false;
  function reset() {
    generation++;
    busy = false; failed = false;
    pageNumber = 0; hasNext = true; fill(grid); drawTabs(); more();
  }
  async function more(retry = false) {
    if (retry) failed = false;
    if (busy || !hasNext || failed || !alive()) return;
    const mine = generation;
    busy = true;
    fill(sentinel, el("div", { class: "spinner" }));
    const target = pageNumber + 1;
    try {
      const data = mode === "search"
        ? await api.get("search", { source: sourceId, q: query, page: target })
        : await api.get("browse", { source: sourceId, page: target, type: mode });
      if (!alive() || mine !== generation) return;
      pageNumber = target;
      hasNext = data.hasNextPage && data.mangas.length > 0;
      const seen = new Set([...grid.children].map((node) => node.dataset.id));
      grid.append(...data.mangas.filter((manga) => !seen.has(String(manga.id))).map((manga, index) => {
        const card = el("button", { type: "button", class: "card", title: manga.title, dataset: { id: String(manga.id) },
          onclick: () => openManga(manga.id, "explorar") },
        coverImage(manga.cover, manga.title, index < 8),
        manga.inLibrary ? el("div", { class: "badges" }, el("span", { class: "badge-lib", text: "En biblioteca" })) : null,
        el("span", { class: "card-title", text: manga.title }));
        return card;
      }));
      fill(sentinel, hasNext ? el("span") : el("span", { class: "muted small", text: grid.children.length ? "No hay más resultados." : "La fuente no devolvió títulos." }));
      state.sourceCache.set(key, true);
    } catch (error) {
      if (!alive() || mine !== generation) return;
      if (error.code === "search_unsupported") hasNext = false;
      failed = true;
      fill(sentinel, el("div", { class: "notice error" }, error.message),
        el("div", { class: "actions" }, verifyButton(error, () => more(true)),
          hasNext || error.code === "source_cloudflare" ? el("button", { class: "btn", type: "button", text: "Reintentar", onclick: () => more(true) }) : null));
    } finally {
      if (mine === generation) busy = false;
    }
    if (mine !== generation || failed) return;
    if (hasNext && alive() && sentinel.getBoundingClientRect().top < innerHeight + 400) more();
  }
  const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) more(); }, { root: view, rootMargin: "600px" });
  observer.observe(sentinel);
  onLeave(() => observer.disconnect());
  drawTabs();
  more();
}

async function renderExtensions(body, alive) {
  let filter = "";
  let langs = new Set(settings.browseLangs);
  fill(body, loading());
  let installed = [];
  try { installed = await api.get("installed-extensions"); } catch { installed = []; }
  if (!alive()) return;
  const list = el("div");
  const status = el("div");
  const loadButton = el("button", { class: "btn btn-tonal", type: "button", onclick: () => loadCatalog() }, icon("refresh"), el("span", { text: state.extensions ? "Recargar catálogo" : "Cargar catálogo de Keiyoushi" }));
  fill(body, 
    el("div", { class: "notice" }, "Las extensiones ejecutan código de terceros y se conectan a sitios externos. Instala solo las que conozcas y úsalas con contenidos a los que tengas acceso autorizado."),
    el("div", { style: "display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:10px" },
      searchBox("Filtrar extensiones", "", (value) => { filter = value.trim().toLocaleLowerCase(); draw(); }), loadButton),
    el("div", { class: "chips", style: "margin-bottom:8px" }, ["es", "es-419", "en", "all", "pt-BR", "ja"].map((code) => {
      const chip = el("button", { type: "button", class: "chip", "aria-pressed": String(langs.has(code)), text: langName(code), onclick: () => {
        if (langs.has(code)) langs.delete(code); else langs.add(code);
        chip.setAttribute("aria-pressed", String(langs.has(code)));
        saveSettings({ browseLangs: [...langs] });
        draw();
      } });
      return chip;
    })),
    status, list);

  async function loadCatalog() {
    loadButton.disabled = true;
    fill(status, el("div", { class: "notice" }, "Consultando el catálogo…"));
    try {
      state.extensions = await api.post("extensions", {});
      fill(status);
    } catch (error) {
      fill(status, el("div", { class: "notice error" }, error.message));
    } finally {
      loadButton.disabled = false;
      draw();
    }
  }

  function extensionRow(extension) {
    const busy = { value: false };
    const act = async (action, button) => {
      if (busy.value) return;
      if (action === "uninstall" && !await confirmDialog("Desinstalar extensión", "Se quitará «" + extension.name + "». Los títulos de la biblioteca se conservan, pero no podrás leerlos en línea hasta reinstalarla.", "Desinstalar", true)) return;
      busy.value = true;
      button.disabled = true;
      try {
        const result = await api.post("extension", { package: extension.pkgName, action });
        extension.isInstalled = result.installed;
        if (action === "update") extension.hasUpdate = false;
        installed = await api.get("installed-extensions").catch(() => installed);
        state.sources = null;
        toast(action === "install" ? extension.name + " instalada. Búscala en Fuentes." : action === "update" ? extension.name + " actualizada." : extension.name + " desinstalada.");
      } catch (error) {
        toast(error.message, true);
      } finally {
        busy.value = false;
        draw();
      }
    };
    const actions = extension.isInstalled
      ? [extension.hasUpdate ? el("button", { class: "btn btn-primary", type: "button", text: "Actualizar", onclick: (event) => act("update", event.currentTarget) }) : null,
        el("button", { class: "btn", type: "button", text: "Desinstalar", onclick: (event) => act("uninstall", event.currentTarget) })]
      : [el("button", { class: "btn btn-tonal", type: "button", text: "Instalar", onclick: (event) => act("install", event.currentTarget) })];
    return el("div", { class: "row source-row" },
      el("div", { class: "source-icon" }, extension.icon
        ? el("img", { src: extension.icon, alt: "", loading: "lazy", onerror: (event) => event.target.replaceWith(extension.name.slice(0, 1).toUpperCase()) })
        : extension.name.slice(0, 1).toUpperCase()),
      el("div", {}, el("div", { class: "row-title", text: extension.name }),
        el("div", { class: "row-sub", text: langName(extension.lang) + " · v" + (extension.versionName || "?") + (extension.isObsolete ? " · Obsoleta" : "") })),
      el("div", { class: "row-actions" }, actions));
  }

  function draw() {
    const match = (extension) => !filter || (extension.name + " " + extension.lang).toLocaleLowerCase().includes(filter);
    const installedRows = installed.filter(match);
    const installedSet = new Set(installed.map((extension) => extension.pkgName));
    const available = (state.extensions || []).filter((extension) => !installedSet.has(extension.pkgName) && !extension.isInstalled && match(extension) && (!langs.size || langs.has(extension.lang)));
    const shown = available.slice(0, 120);
    fill(list, 
      el("h2", { class: "list-section", text: "Instaladas" }),
      installedRows.length ? el("div", { class: "list" }, installedRows.map(extensionRow)) : el("p", { class: "muted small", style: "padding:8px 12px", text: "No hay extensiones instaladas." }),
      state.extensions ? [
        el("h2", { class: "list-section", text: "Disponibles · " + available.length }),
        el("div", { class: "list" }, shown.map(extensionRow)),
        available.length > shown.length ? el("p", { class: "muted small", style: "padding:8px 12px", text: "Se muestran 120 de " + available.length + ". Escribe para filtrar." }) : null,
      ] : el("p", { class: "muted small", style: "padding:8px 12px", text: "Carga el catálogo para ver las extensiones disponibles." }));
  }
  draw();
}

async function renderGlobal(body, alive) {
  const results = el("div");
  fill(body, 
    el("div", { style: "margin-bottom:14px" }, searchBox("Buscar en todas las fuentes", "", null, (value) => run(value))),
    results);
  let sources;
  try { sources = (await loadSources()).filter((source) => source.id !== "0" && settings.browseLangs.includes(source.lang)); } catch (error) { fill(results, errorBox(error)); return; }
  if (!sources.length) {
    fill(results, el("div", { class: "notice" }, "Instala una extensión para buscar en fuentes en línea."));
    return;
  }
  fill(results, empty("(・ω・)", "Escribe un título y pulsa Enter para buscarlo en tus " + sources.length + (sources.length === 1 ? " fuente." : " fuentes.")));
  let token = 0;
  async function run(query) {
    if (!query) return;
    const mine = ++token;
    const rows = sources.map((source) => {
      const strip = el("div", { class: "strip" }, el("div", { class: "spinner" }));
      const row = el("section", { class: "global-row" },
        el("header", {}, el("h3", { text: source.name }), el("span", { class: "lang-tag", text: source.lang }), el("span", { class: "spacer" }),
          el("button", { class: "btn", type: "button", text: "Ver todo", onclick: () => navigate("fuente/" + source.id + "/" + encodeURIComponent(query)) })),
        strip);
      return { source, strip, row };
    });
    fill(results, ...rows.map((item) => item.row));
    let cursor = 0;
    const worker = async () => {
      while (cursor < rows.length && mine === token && alive()) {
        const item = rows[cursor++];
        try {
          const data = await api.get("global", { source: item.source.id, q: query, page: 1 });
          if (mine !== token) return;
          fill(item.strip, ...(data.mangas.length ? data.mangas.slice(0, 20).map((manga) => el("button", { type: "button", class: "card", title: manga.title, onclick: () => openManga(manga.id, "explorar") },
            coverImage(manga.cover, manga.title), manga.inLibrary ? el("div", { class: "badges" }, el("span", { class: "badge-lib", text: "En biblioteca" })) : null,
            el("span", { class: "card-title", text: manga.title }))) : [el("span", { class: "muted small", text: "Sin resultados." })]));
        } catch (error) {
          if (mine === token) fill(item.strip, el("span", { class: "muted small", text: error.message }));
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  }
}

/* =================================================================== */
/* Downloads                                                            */
async function renderDownloads(page, _args, alive) {
  const actions = el("div", { style: "display:flex;gap:6px" });
  const queueNode = el("div");
  const doneNode = el("div", {}, loading());
  page.append(topbar("Descargas", actions), queueNode, doneNode);
  let timer = 0;
  onLeave(() => clearTimeout(timer));
  let lastCount = -1;

  async function tick() {
    clearTimeout(timer);
    try {
      const status = await api.get("queue");
      if (!alive()) return;
      refreshQueueBadge(status);
      drawQueue(status);
      if (status.queue.length !== lastCount) {
        lastCount = status.queue.length;
        loadDone();
      }
      timer = setTimeout(tick, status.queue.length ? 1500 : 5000);
    } catch (error) {
      if (!alive()) return;
      fill(queueNode, el("div", { class: "notice error" }, error.message));
      timer = setTimeout(tick, 5000);
    }
  }

  async function act(action, ids) {
    try { drawQueue(await api.post("queue", { action, ids })); } catch (error) { toast(error.message, true); }
  }
  async function move(chapter, to) {
    try { drawQueue(await api.post("queue", { action: "move", chapter, to })); } catch (error) { toast(error.message, true); }
  }

  function drawQueue(status) {
    fill(actions, 
      status.queue.length ? (status.running
        ? el("button", { class: "btn", type: "button", onclick: () => act("stop") }, icon("pause"), el("span", { text: "Pausar" }))
        : el("button", { class: "btn btn-primary", type: "button", onclick: () => act("start") }, icon("play"), el("span", { text: "Reanudar" }))) : null,
      status.queue.length ? el("button", { class: "btn", type: "button", onclick: async () => {
        if (await confirmDialog("Vaciar la cola", "Se cancelarán " + status.queue.length + " descargas pendientes. Lo ya descargado se conserva.", "Vaciar", true)) act("clear");
      } }, icon("trash"), el("span", { text: "Vaciar cola" })) : null);
    if (!status.queue.length) {
      fill(queueNode);
      return;
    }
    fill(queueNode, 
      el("h2", { class: "list-section", text: "En cola · " + status.queue.length + (status.running ? "" : " · en pausa") }),
      el("div", { class: "list" }, status.queue.map((item, index) => el("div", { class: "row" },
        thumb(item.manga.cover),
        el("div", {}, el("div", { class: "row-title", text: item.manga.title }),
          el("div", { class: "row-sub", text: item.chapter.name + " · " + ({ QUEUED: "En espera", DOWNLOADING: Math.round(item.progress * 100) + " %", ERROR: "Error tras " + item.tries + " intentos", FINISHED: "Terminado" }[item.state] || item.state) }),
          el("div", { class: "progress" }, el("i", { style: "width:" + Math.round(item.progress * 100) + "%" }))),
        el("div", { class: "row-actions" },
          iconButton("up", "Subir en la cola", () => move(item.chapter.id, index - 1), { disabled: index === 0 }),
          iconButton("down", "Bajar en la cola", () => move(item.chapter.id, index + 1), { disabled: index === status.queue.length - 1 }),
          iconButton("close", "Quitar de la cola", () => act("remove", [item.chapter.id])))))));
  }

  async function loadDone() {
    try {
      const rows = await api.get("downloads");
      if (!alive()) return;
      if (!rows.length) {
        fill(doneNode, empty("(・∀・)", "No hay capítulos descargados. Descárgalos desde la ficha de un título para leerlos sin conexión."));
        return;
      }
      fill(doneNode, el("h2", { class: "list-section", text: "Descargados · " + rows.length }),
        ...groupBy(rows, (row) => row.manga.id).map(([, group]) => el("details", { class: "list", open: group.length <= 3 },
          el("summary", { class: "row", style: "cursor:pointer;list-style:none" },
            el("button", { class: "thumb", type: "button", style: "padding:0;border:0", title: "Abrir ficha", onclick: (event) => {
              event.preventDefault(); event.stopPropagation(); openManga(group[0].manga.id, "descargas");
            } }, group[0].manga.cover ? el("img", { src: group[0].manga.cover, alt: "", loading: "lazy", onerror: (event) => event.target.remove() }) : null),
            el("div", {}, el("div", { class: "row-title", text: group[0].manga.title }), el("div", { class: "row-sub", text: group.length + (group.length === 1 ? " capítulo" : " capítulos") + " · clic para mostrar u ocultar" })),
            el("div", { class: "row-actions" }, iconButton("trash", "Borrar todas las descargas de este título", async (event) => {
              event.preventDefault();
              if (!await confirmDialog("Borrar descargas", "Se borrarán " + group.length + " capítulos descargados de «" + group[0].manga.title + "».", "Borrar", true)) return;
              try { await api.post("delete-downloads", { ids: group.map((row) => row.id) }); loadDone(); } catch (error) { toast(error.message, true); }
            }))),
          group.map((row) => chapterListRow(row, { child: true, title: row.name, sub: row.read ? "Leído" : row.lastPageRead ? "Página " + (row.lastPageRead + 1) : "Sin leer",
            action: iconButton("trash", "Borrar descarga", async (event) => {
              event.stopPropagation();
              try { await api.post("delete-downloads", { ids: [row.id] }); loadDone(); } catch (error) { toast(error.message, true); }
            }) })))));
    } catch (error) {
      fill(doneNode, errorBox(error, loadDone));
    }
  }
  tick();
}

/* =================================================================== */
/* More / settings                                                      */
async function renderMore(page, _args, alive) {
  const segmented = (key, values) => el("div", { class: "segmented" }, Object.entries(values).map(([value, label]) =>
    el("button", { type: "button", "aria-pressed": String(String(settings[key]) === value), text: label, onclick: (event) => {
      saveSettings({ [key]: typeof DEFAULTS[key] === "number" ? Number(value) : value });
      for (const button of event.currentTarget.parentElement.children) button.setAttribute("aria-pressed", String(button === event.currentTarget));
    } })));
  const toggle = (key) => {
    const input = el("input", { type: "checkbox", class: "switch" });
    input.checked = Boolean(settings[key]);
    input.addEventListener("change", () => saveSettings({ [key]: input.checked }));
    return input;
  };
  const select = (key, values) => {
    const node = el("select", { class: "input" }, Object.entries(values).map(([value, label]) => {
      const option = new Option(label, value);
      option.selected = settings[key] === value;
      return option;
    }));
    node.addEventListener("change", () => saveSettings({ [key]: node.value }));
    return node;
  };
  const categoriesNode = el("div", { class: "list" });
  // Engine-side options (Suwayomi settings), loaded apart so a slow engine does not block the page.
  const engineNode = el("div", {}, el("p", { class: "muted small", text: "Cargando ajustes del motor…" }));
  (async () => {
    let state;
    try { state = await api.get("engine-settings"); } catch (error) { if (alive()) fill(engineNode, errorBox(error)); return; }
    if (!alive()) return;
    const save = async (patch, control) => {
      try { state = await api.post("engine-settings", { value: patch }); }
      catch (error) { toast(error.message, true); if (control) control.checked = !control.checked; }
    };
    const engineToggle = (key) => {
      const input = el("input", { type: "checkbox", class: "switch" });
      input.checked = Boolean(state[key]);
      input.addEventListener("change", () => save({ [key]: input.checked }, input));
      return input;
    };
    const engineSelect = (key, values) => {
      const node = el("select", { class: "input" }, Object.entries(values).map(([value, label]) => {
        const option = new Option(label, value);
        option.selected = Number(state[key]) === Number(value);
        return option;
      }));
      node.addEventListener("change", () => save({ [key]: Number(node.value) }));
      return node;
    };
    fill(engineNode,
      setting("Actualización automática", "Cada cuánto busca capítulos nuevos mientras Hondana está abierto.",
        engineSelect("globalUpdateInterval", { 0: "Nunca", 6: "Cada 6 horas", 12: "Cada 12 horas", 24: "Cada día", 48: "Cada 2 días", 168: "Cada semana" })),
      setting("Omitir títulos completados", "No busca novedades en series marcadas como finalizadas.", engineToggle("excludeCompleted")),
      setting("Omitir títulos sin empezar", "No busca novedades en títulos de los que no has leído nada.", engineToggle("excludeNotStarted")),
      setting("Omitir títulos con capítulos sin leer", "No busca novedades mientras queden capítulos pendientes.", engineToggle("excludeEntryWithUnreadChapters")),
      setting("Descargar capítulos nuevos", "Descarga automáticamente lo que encuentre la actualización.", engineToggle("autoDownloadNewChapters")),
      setting("Borrar al terminar de leer", "Al pasar a otro capítulo o cerrar el lector, borra la descarga del que terminaste.", toggle("deleteAfterRead")),
      setting("Límite por título", "Máximo de capítulos nuevos que se descargan de una vez (0 = sin límite).",
        engineSelect("autoDownloadNewChaptersLimit", { 0: "Sin límite", 1: "1", 3: "3", 5: "5", 10: "10" })));
  })();

  page.append(topbar("Más"), el("div", { class: "settings" },
    el("section", {}, el("h2", { text: "Apariencia" }),
      setting("Tema", null, segmented("theme", { dark: "Oscuro", light: "Claro" }))),
    el("section", {}, el("h2", { text: "Biblioteca" }),
      setting("Actualizar al abrir", "Busca capítulos nuevos de tus títulos al iniciar Hondana.", toggle("updateOnStart")),
      setting("Insignias de capítulos", "Muestra no leídos y descargados sobre las portadas.", toggle("libraryBadges")),
      setting("Botón continuar", "Muestra un acceso para seguir leyendo sobre cada portada.", toggle("libraryContinue"))),
    el("section", {}, el("h2", { text: "Actualizaciones y descargas" }), engineNode),
    el("section", {}, el("h2", { text: "Datos y respaldos" }), backupSection(alive)),
    el("section", {}, el("h2", { text: "Categorías" }), categoriesNode,
      el("div", {}, el("button", { class: "btn", type: "button", onclick: async () => {
        const name = await promptDialog("Nueva categoría");
        if (name) { try { await api.post("category", { action: "create", name }); drawCategories(); } catch (error) { toast(error.message, true); } }
      } }, icon("plus"), el("span", { text: "Nueva categoría" })))),
    el("section", {}, el("h2", { text: "Lector" }),
      setting("Modo predeterminado", "Cada título recuerda el modo que elijas en el lector.", select("readerMode", MODES)),
      setting("Ajuste de página", null, select("fit", FITS)),
      setting("Doble página", "En modos paginados, muestra dos páginas verticales juntas.", toggle("doublePage")),
      setting("Recortar bordes (paginado)", "Quita los márgenes blancos o negros de las páginas escaneadas.", toggle("cropBorders")),
      setting("Recortar bordes (webtoon)", "Quita solo los márgenes laterales; los espacios entre viñetas se mantienen.", toggle("cropBordersWebtoon")),
      setting("Saltar capítulos filtrados", "Al pasar de capítulo, el lector salta los que ocultan los filtros de la lista (sin leer, descargados, con marcador).", toggle("skipFiltered")),
      setting("Fondo", null, segmented("background", { black: "Negro", gray: "Gris", white: "Blanco" })),
      setting("Número de página", null, toggle("pageNumber")),
      setting("Zonas de toque", "Clic en las zonas para pasar página; el resto abre el menú.", toggle("tapZones")),
      setting("Distribución de zonas", "Automático usa «En L» en webtoon y vertical, y «Lados» en paginado.", select("tapLayout", TAP_LAYOUTS)),
      setting("Páginas precargadas", "Más páginas hacen la lectura más fluida pero usan más memoria.", segmented("preload", { 2: "2", 4: "4", 6: "6", 8: "8" }))),
    el("section", {}, el("h2", { text: "Atajos del lector" }),
      el("div", { class: "shortcuts" },
        [["← →", "Página anterior / siguiente (según dirección)"], ["Espacio", "Avanzar · Mayús+Espacio retrocede"], ["↑ ↓", "Desplazar o pasar página"],
          ["[ ]", "Capítulo anterior / siguiente"], ["Inicio Fin", "Primera / última página"], ["F · F11", "Pantalla completa"],
          ["M · Enter", "Mostrar u ocultar el menú"], ["B", "Marcador del capítulo"], ["D", "Doble página"], ["Ctrl + rueda · + −", "Zoom"], ["Esc", "Salir"]]
          .map(([keys, text]) => [el("span", {}, keys.split(" ").map((key) => el("span", { class: "kbd", text: key }))), el("span", { text })]))),
    el("section", {}, el("h2", { text: "Acerca de" }),
      el("div", { class: "setting" }, el("span", {}, el("strong", { text: "Hondana" }),
        el("small", { text: "Lector de manga para Windows inspirado en Mihon, con Suwayomi como motor local. Proyecto independiente, no afiliado a Mihon, Tachiyomi ni Suwayomi." }))),
      el("div", { class: "setting" }, el("span", {}, el("strong", { text: "Capítulo de muestra" }), el("small", { text: "Abre «La estación de lluvia» para probar el lector." })),
        el("button", { class: "btn", type: "button", text: "Abrir", onclick: () => navigate("fuente/0/" + encodeURIComponent("La estación de lluvia")) })))));

  async function drawCategories() {
    let library;
    try { library = await loadLibrary(true); } catch (error) { fill(categoriesNode, el("div", { class: "notice error" }, error.message)); return; }
    if (!alive()) return;
    const categories = library.categories.filter((category) => category.id !== 0);
    const act = async (body) => { try { await api.post("category", body); drawCategories(); } catch (error) { toast(error.message, true); } };
    fill(categoriesNode, ...(categories.length ? categories.map((category, index) => el("div", { class: "row", style: "min-height:52px" },
      icon("label"),
      el("div", {}, el("div", { class: "row-title", text: category.name }),
        el("div", { class: "row-sub", text: library.mangas.filter((manga) => manga.categories.includes(category.id)).length + " títulos" })),
      el("div", { class: "row-actions" },
        iconButton("up", "Subir", () => act({ action: "move", id: category.id, position: index }), { disabled: index === 0 }),
        iconButton("down", "Bajar", () => act({ action: "move", id: category.id, position: index + 2 }), { disabled: index === categories.length - 1 }),
        iconButton("edit", "Renombrar", async () => { const name = await promptDialog("Renombrar categoría", category.name); if (name) act({ action: "rename", id: category.id, name }); }),
        iconButton("trash", "Eliminar", async () => {
          if (await confirmDialog("Eliminar categoría", "Se eliminará «" + category.name + "». Sus títulos seguirán en la biblioteca.", "Eliminar", true)) act({ action: "delete", id: category.id });
        })))) : [el("p", { class: "muted small", style: "padding:8px 12px", text: "Sin categorías. Los títulos se muestran juntos en la biblioteca." })]));
  }
  drawCategories();
}

/* =================================================================== */
/* Badges & boot                                                        */
function refreshQueueBadge(status) {
  const badge = document.getElementById("queue-badge");
  const count = status.queue.length;
  badge.hidden = !count;
  badge.textContent = count > 99 ? "99+" : String(count);
}

async function refreshBadges() {
  try {
    const [{ rows }, status] = await Promise.all([api.get("updates"), api.get("queue")]);
    const seen = Number(localStorage.getItem("yomu.updatesSeen") || 0);
    const fresh = rows.filter((row) => row.fetchedAt > seen && !row.read).length;
    const badge = document.getElementById("updates-badge");
    badge.hidden = !fresh;
    badge.textContent = fresh > 99 ? "99+" : String(fresh);
    refreshQueueBadge(status);
  } catch { /* badges are optional */ }
}

async function boot() {
  hydrateIcons();
  applyTheme();
  window.addEventListener("hashchange", route);
  try {
    const stored = await api.get("settings");
    settings = sanitizeSettings(stored);
    applyTheme();
    setEngine("ok", "Suwayomi conectado");
  } catch (error) {
    setEngine("error", error.message);
  }
  route();
  refreshBadges();
}

boot();
