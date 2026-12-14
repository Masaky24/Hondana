/* SPDX-License-Identifier: MPL-2.0 */
// Full screen reader modelled on Mihon's reading flow, adapted to mouse and keyboard.

export const MODES = {
  rtl: "Paginado (der. a izq.)",
  ltr: "Paginado (izq. a der.)",
  vertical: "Paginado vertical",
  webtoon: "Webtoon",
  continuous: "Vertical continuo",
};
export const FITS = { screen: "Ajustar a pantalla", width: "Ajustar al ancho", height: "Ajustar al alto", original: "Tamaño original" };
const PAGED = new Set(["rtl", "ltr", "vertical"]);
// Settings a title can keep for itself ("Ajustes propios para este título"); the rest stay general.
export const SERIES_KEYS = ["fit", "doublePage", "doubleOffset", "webtoonWidth", "cropBorders", "cropBordersWebtoon", "background"];
const KEEP_IMAGES = 10;

const byId = (id) => document.getElementById(id);
const root = byId("reader");
const stage = byId("reader-stage");
const sheet = byId("reader-sheet");
const slider = byId("reader-slider");
const hint = byId("reader-hint");
const pageNumber = byId("reader-page-number");

let session = null;

function fill(node, ...children) {
  node.replaceChildren(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
}
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "dataset") Object.assign(node.dataset, value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

function flash(text) {
  hint.textContent = text;
  hint.classList.add("show");
  clearTimeout(flash.timer);
  flash.timer = setTimeout(() => hint.classList.remove("show"), 900);
}

/* ------------------------------------------------------------------ */
/* Border cropping, like Mihon's "Crop borders": finds the plain white or black margin
   of a scanned page and cuts it, so the art fills more of the screen. */
const CROP_SAMPLE = 480;          // analyse a reduced copy, at most this many pixels across
const CROP_TOLERANCE = 28;        // colour distance still counted as border
const CROP_NOISE = 0.006;         // share of "ink" pixels a border row or column may have

export function findBorders(data, width, height, sides = "all") {
  const at = (x, y) => (y * width + x) * 4;
  const corners = [at(0, 0), at(width - 1, 0), at(0, height - 1), at(width - 1, height - 1)];
  const luma = (i) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  const light = corners.filter((i) => luma(i) >= 215).length;
  const dark = corners.filter((i) => luma(i) <= 40).length;
  if (light < 3 && dark < 3) return null;   // no plain margin: leave the page alone
  const target = light >= 3 ? 255 : 0;
  const ink = (i) => Math.abs(data[i] - target) > CROP_TOLERANCE || Math.abs(data[i + 1] - target) > CROP_TOLERANCE ||
    Math.abs(data[i + 2] - target) > CROP_TOLERANCE;
  const rowPlain = (y) => { let n = 0; const limit = width * CROP_NOISE; for (let x = 0; x < width; x++) if (ink(at(x, y)) && ++n > limit) return false; return true; };
  const colPlain = (x) => { let n = 0; const limit = height * CROP_NOISE; for (let y = 0; y < height; y++) if (ink(at(x, y)) && ++n > limit) return false; return true; };
  let top = 0, bottom = height - 1, left = 0, right = width - 1;
  if (sides === "all") {
    while (top < bottom && rowPlain(top)) top++;
    while (bottom > top && rowPlain(bottom)) bottom--;
  }
  while (left < right && colPlain(left)) left++;
  while (right > left && colPlain(right)) right--;
  const w = right - left + 1, h = bottom - top + 1;
  // A blank or nearly blank page, or a crop that would eat most of it, is shown as it is.
  if (w < width * 0.4 || h < height * 0.4) return null;
  if (left + (width - 1 - right) < width * 0.02 && top + (height - 1 - bottom) < height * 0.02) return null;
  return { left, top, right, bottom };
}

// Returns a blob URL of the cropped page, or null when there is nothing worth cutting.
async function cropPage(image, sides) {
  const W = image.naturalWidth, H = image.naturalHeight;
  if (!W || !H) return null;
  const scale = Math.min(1, CROP_SAMPLE / W, 4000 / H);
  const sw = Math.max(1, Math.round(W * scale)), sh = Math.max(1, Math.round(H * scale));
  const probe = document.createElement("canvas");
  probe.width = sw; probe.height = sh;
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, sw, sh);
  let pixels;
  try { pixels = ctx.getImageData(0, 0, sw, sh).data; } catch { return null; }  // cross-origin image
  const box = findBorders(pixels, sw, sh, sides);
  if (!box) return null;
  // Back to full size, keeping a small margin so line art is never shaved.
  const pad = Math.round(Math.max(W, H) * 0.004);
  const x0 = Math.max(0, Math.floor(box.left / scale) - pad), y0 = Math.max(0, Math.floor(box.top / scale) - pad);
  const x1 = Math.min(W, Math.ceil((box.right + 1) / scale) + pad), y1 = Math.min(H, Math.ceil((box.bottom + 1) / scale) + pad);
  const out = document.createElement("canvas");
  out.width = x1 - x0; out.height = y1 - y0;
  out.getContext("2d").drawImage(image, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  const blob = await new Promise((resolve) => out.toBlob(resolve, "image/jpeg", 0.95));
  return blob ? URL.createObjectURL(blob) : null;
}

/* Image cache: keeps a bounded window of decoded pages around the reader */
class PageCache {
  // crop() is asked when each page loads: false, "all" (paged) or "sides" (strips).
  constructor(urls, crop = () => false) {
    this.urls = urls;
    this.crop = crop;
    this.items = new Map();
    this.sizes = new Map();
  }
  get(index) {
    if (index < 0 || index >= this.urls.length) return null;
    let item = this.items.get(index);
    if (!item) {
      const image = new Image();
      image.decoding = "async";
      image.draggable = false;
      image.alt = "Página " + (index + 1);
      item = { image, ready: null, blob: null };
      const ready = new Promise((resolve, reject) => {
        let checked = false;
        image.onload = async () => {
          const sides = checked ? false : this.crop();
          checked = true;
          if (sides) {
            const url = await cropPage(image, sides).catch(() => null);
            if (url && this.items.get(index) === item) { item.blob = url; image.src = url; return; }  // onload runs again
            if (url) URL.revokeObjectURL(url);
          }
          this.sizes.set(index, { w: image.naturalWidth, h: image.naturalHeight });
          image.decode().catch(() => {}).then(() => resolve(image));
        };
        image.onerror = () => reject(new Error("No se pudo cargar la página " + (index + 1) + "."));
      });
      ready.catch(() => {});
      image.src = this.urls[index];
      item.ready = ready;
      this.items.set(index, item);
    }
    return item;
  }
  retry(index) {
    this.release(index);
    return this.get(index);
  }
  release(index) {
    const item = this.items.get(index);
    if (!item) return;
    item.image.src = "";
    if (item.blob) URL.revokeObjectURL(item.blob);
    this.items.delete(index);
  }
  wide(index) {
    const size = this.sizes.get(index);
    return size ? size.w > size.h * 1.08 : false;
  }
  known(index) { return this.sizes.has(index); }
  trim(center) {
    for (const index of this.items.keys()) {
      if (Math.abs(index - center) > KEEP_IMAGES) this.release(index);
    }
  }
  clear() {
    for (const index of [...this.items.keys()]) this.release(index);
    this.sizes.clear();
  }
}

// Tap layouts, after Mihon's: -1 previous, 1 next, 0 menu. x and y are 0..1 in reading order
// (a right-to-left book is mirrored before asking).
export const TAP_LAYOUTS = { auto: "Automático", sides: "Lados", l: "En L", kindle: "Tipo Kindle", edge: "Bordes" };
export function tapZone(layout, x, y) {
  const left = x < 1 / 3, right = x > 2 / 3, top = y < 1 / 3, bottom = y > 2 / 3;
  switch (layout) {
    case "l": return top || (left && !bottom) ? -1 : bottom || (right && !top) ? 1 : 0;
    case "kindle": return top ? 0 : left ? -1 : 1;
    case "edge": return left || right ? 1 : bottom ? -1 : 0;
    default: return left ? -1 : right ? 1 : 0;
  }
}

function pickSeries(source) {
  const out = {};
  for (const key of SERIES_KEYS) if (source[key] !== undefined) out[key] = source[key];
  return out;
}

/* ------------------------------------------------------------------ */
export function openReader(options) {
  closeReader(true);
  session = new ReaderSession(options);
  return session;
}

export function closeReader(silent = false) {
  if (!session) return;
  const current = session;
  session = null;
  current.destroy(silent);
}

export function readerOpen() { return Boolean(session); }

class ReaderSession {
  constructor({ api, manga, chapters, chapterId, settings, mode, own, onClose, onSettings, onMode, onOwn, toast, verifyButton }) {
    this.api = api;
    this.verifyButton = verifyButton || (() => null);
    this.manga = manga;
    this.chapters = chapters.slice().sort((a, b) => a.sourceOrder - b.sourceOrder);
    // global: the app-wide values; own: this title's overrides, or null when it follows them.
    this.global = { ...settings };
    this.own = own && typeof own === "object" ? pickSeries(own) : null;
    this.settings = { ...this.global, ...(this.own || {}) };
    this.onOwn = onOwn;
    this.mode = MODES[mode] ? mode : settings.readerMode;
    this.onClose = onClose;
    this.onSettings = onSettings;
    this.onMode = onMode;
    this.toast = toast;
    this.zoom = 1;
    this.index = 0;
    this.spread = [0];
    this.atTransition = null;
    this.saveTimer = 0;
    this.abort = new AbortController();
    this.listeners = [];
    this.wheelDebt = 0;
    this.cursorTimer = 0;
    this.changed = false;

    root.hidden = false;
    byId("app").inert = true;
    byId("reader-manga").textContent = manga.title;
    this.applyLook();
    this.bindControls();
    this.setMenu(true);
    stage.focus({ preventScroll: true });
    this.load(chapterId, null);
  }

  /* ---------------- chapter loading ---------------- */
  chapterIndex(id) { return this.chapters.findIndex((chapter) => chapter.id === id); }
  neighbour(step) {
    const index = this.chapterIndex(this.chapter?.id) + step;
    return this.chapters[index] || null;
  }

  // "Delete after reading": only once the reader has moved away, so a finished chapter can
  // still be scrolled back while open.
  dropFinished(keep) {
    const ids = [...(this.finishedDownloads || [])].filter((id) => id !== keep);
    if (!ids.length) return;
    ids.forEach((id) => this.finishedDownloads.delete(id));
    saveChain = saveChain.then(() => this.api.post("delete-downloads", { ids })).then(() => {
      for (const chapter of this.chapters) if (ids.includes(chapter.id)) chapter.downloaded = false;
      this.changed = true;
    }, () => {});
  }

  async load(chapterId, startAt) {
    this.flushProgress();
    this.dropFinished(chapterId);
    const token = Symbol("load");
    this.loading = token;
    this.pageToken = token;
    const chapter = this.chapters[this.chapterIndex(chapterId)];
    this.chapter = chapter;
    this.atTransition = null;
    this.cache?.clear();
    this.cache = null;
    this.pages = [];
    byId("reader-chapter").textContent = chapter ? chapter.name : "";
    this.updateChapterButtons();
    this.renderMessage(el("div", { class: "page-loading" }, el("div", { class: "spinner" }), el("span", { text: "Cargando " + (chapter?.name || "capítulo") + "…" })));
    try {
      await saveChain;
      if (this.loading !== token) return;
      // The next chapter may already be waiting, with its first pages loaded.
      const ready = this.upcoming?.id === chapterId ? this.upcoming : null;
      this.upcoming = null;
      const data = ready ? ready.data : await this.api.get("pages", { chapter: chapterId }, this.abort.signal);
      if (this.loading !== token) return;
      Object.assign(chapter, data.chapter);
      chapter.savedPage = chapter.lastPageRead;
      this.pages = data.pages;
      this.cache = ready?.cache || this.newCache(this.pages);
      byId("reader-bookmark").setAttribute("aria-pressed", String(Boolean(chapter.bookmarked)));
      if (!this.pages.length) {
        this.renderMessage(el("div", { class: "page-error" }, el("strong", { text: "Este capítulo no tiene páginas." })));
        return;
      }
      let start = startAt;
      if (start === null || start === undefined) {
        start = !chapter.read && chapter.lastPageRead > 0 && chapter.lastPageRead < this.pages.length ? chapter.lastPageRead : 0;
      } else if (start < 0) {
        start = this.pages.length - 1;
      }
      slider.max = String(this.pages.length);
      byId("reader-page-total").textContent = String(this.pages.length);
      this.render(start);
    } catch (error) {
      if (this.loading !== token || this.abort.signal.aborted) return;
      this.renderMessage(el("div", { class: "page-error" },
        el("strong", { text: "No se pudo abrir el capítulo" }),
        el("span", { text: error.message }),
        this.verifyButton(error, () => this.load(chapterId, startAt)),
        el("button", { class: "btn", type: "button", text: "Reintentar", onclick: () => this.load(chapterId, startAt) })));
    }
  }

  updateChapterButtons() {
    const rtl = this.mode === "rtl";
    const prev = this.neighbour(-1);
    const next = this.neighbour(1);
    const left = byId("reader-prev-ch");
    const right = byId("reader-next-ch");
    // Like Mihon, the buttons follow reading direction.
    left.disabled = !(rtl ? next : prev);
    right.disabled = !(rtl ? prev : next);
    left.title = rtl ? "Capítulo siguiente" : "Capítulo anterior";
    right.title = rtl ? "Capítulo anterior" : "Capítulo siguiente";
  }

  renderMessage(node) {
    this.teardownStrip();
    fill(stage, el("div", { class: "transition-page" }, node));
  }

  /* ---------------- rendering ---------------- */
  render(index) {
    if (PAGED.has(this.mode)) this.renderPaged(index);
    else this.renderStrip(index);
  }

  async renderPaged(index, fromEnd = false) {
    this.teardownStrip();
    index = Math.max(0, Math.min(index, this.pages.length - 1));
    this.atTransition = null;
    const token = Symbol("page");
    this.pageToken = token;
    const spread = await this.computeSpread(index, fromEnd);
    if (this.pageToken !== token) return;
    this.spread = spread;
    this.index = spread[0];
    const holder = el("div", { class: "paged", dataset: { fit: this.settings.fit, dir: this.mode === "rtl" ? "rtl" : "ltr" } });
    fill(stage, holder);
    holder.style.setProperty("--fit-w", spread.length > 1 ? "50vw" : "100vw");
    this.applyZoom();
    for (const page of spread) {
      const item = this.cache.get(page);
      const slot = el("div", { class: "page-loading" }, el("div", { class: "spinner" }));
      holder.append(slot);
      item.ready.then((image) => {
        if (this.pageToken !== token) return;
        slot.replaceWith(image);
        this.applyZoom();
        stage.scrollTop = 0;
        this.centerX();
      }, (error) => {
        if (this.pageToken !== token) return;
        slot.replaceWith(el("div", { class: "page-error" },
          el("span", { text: error.message }),
          el("button", { class: "btn", type: "button", text: "Reintentar", onclick: () => { this.cache.retry(page); this.renderPaged(this.index); } })));
      });
    }
    stage.scrollTop = 0;
    this.pageChanged(false);
    Promise.all(spread.map((page) => this.cache.get(page).ready)).then(() => {
      if (this.pageToken === token) this.scheduleProgress(spread[spread.length - 1]);
    }, () => {});
    // Preload ahead (and one behind) like Mihon's page loader.
    const wanted = Number(this.settings.preload);
    const ahead = Number.isFinite(wanted) ? Math.min(8, Math.max(1, Math.round(wanted))) : 4;
    for (let step = 1; step <= ahead; step++) this.cache.get(spread[spread.length - 1] + step);
    this.cache.get(spread[0] - 1);
    this.cache.trim(this.index);
  }

  async computeSpread(index, fromEnd) {
    if (!this.settings.doublePage || this.mode === "vertical") return [index];
    const offset = this.settings.doubleOffset ? 1 : 0;
    const pairStart = (page) => page >= offset && (page - offset) % 2 === 0;
    const cache = this.cache;
    const wait = (page) => cache.get(page)?.ready.catch(() => null);
    const wide = (page) => cache.wide(page);
    if (fromEnd) {
      // Going backwards: try to show [index-1, index].
      if (!pairStart(index) && index - 1 >= offset) {
        await Promise.all([wait(index), wait(index - 1)]);
        if (!wide(index) && !wide(index - 1)) return [index - 1, index];
      }
      return [index];
    }
    if (index < offset) return [index];
    if (!pairStart(index)) {
      if (index - 1 >= offset) {
        await Promise.all([wait(index), wait(index - 1)]);
        if (!wide(index) && !wide(index - 1)) return [index - 1, index];
      }
      return [index];
    }
    if (index + 1 >= this.pages.length) return [index];
    await Promise.all([wait(index), wait(index + 1)]);
    if (wide(index) || wide(index + 1)) return [index];
    return [index, index + 1];
  }

  renderStrip(index) {
    this.pageToken = Symbol("strip");
    this.teardownStrip();
    this.atTransition = null;
    const strip = el("div", { class: "strip-pages", dataset: { gap: String(this.mode === "continuous") } });
    strip.style.setProperty("--strip-w", Math.round(this.settings.webtoonWidth * this.zoom) + "%");
    const frames = this.pages.map((url, page) => {
      const frame = el("div", { class: "strip-frame", dataset: { page: String(page) } },
        el("div", { class: "page-loading" }, el("div", { class: "spinner" }), el("span", { text: String(page + 1) })));
      return frame;
    });
    strip.append(...frames, this.transitionNode());
    fill(stage, strip);
    this.strip = strip;
    this.frames = frames;
    this.observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const page = Number(entry.target.dataset.page);
        if (entry.isIntersecting) this.fillFrame(entry.target, page);
        else this.emptyFrame(entry.target, page);
      }
    }, { root: stage, rootMargin: "2400px 0px" });
    frames.forEach((frame) => this.observer.observe(frame));
    this.index = index;
    requestAnimationFrame(() => {
      this.scrollToFrame(index, 0);
      this.pageChanged();
    });
  }

  fillFrame(frame, page) {
    frame.dataset.wanted = "1";
    if (frame.querySelector("img") || frame.dataset.loading === "1") return;
    frame.dataset.loading = "1";
    const item = this.cache.get(page);
    item.ready.finally(() => { delete frame.dataset.loading; }).catch(() => {});
    item.ready.then((image) => {
      // The frame may have scrolled away while the image loaded: do not keep it then.
      if (!frame.isConnected || !this.observer || frame.dataset.wanted !== "1") return;
      const anchor = this.stripPosition();
      fill(frame, image);
      frame.classList.add("ready");
      frame.style.aspectRatio = image.naturalWidth + " / " + image.naturalHeight;
      // Keep the visible page anchored while earlier images settle their height.
      if (page < anchor.page) this.scrollToFrame(anchor.page, anchor.fraction);
    }, (error) => {
      if (!frame.isConnected) return;
      fill(frame, el("div", { class: "page-error" }, el("span", { text: error.message }),
        el("button", { class: "btn", type: "button", text: "Reintentar", onclick: () => { this.cache.retry(page); fill(frame); this.fillFrame(frame, page); } })));
    });
  }

  emptyFrame(frame, page) {
    delete frame.dataset.wanted;
    const image = frame.querySelector("img");
    if (!image) {
      const pending = this.cache?.items.get(page);
      if (pending && frame.dataset.loading === "1") {
        this.cache.release(page);
        delete frame.dataset.loading;
      }
      return;
    }
    // Release far images but keep the measured height so the scroll position holds.
    frame.style.height = frame.offsetHeight + "px";
    fill(frame);
    frame.classList.remove("ready");
    frame.style.height = "";
    this.cache.release(page);
  }

  teardownStrip() {
    this.observer?.disconnect();
    this.observer = null;
    this.strip = null;
    this.frames = null;
  }

  stripPosition() {
    const frames = this.frames || [];
    const top = stage.scrollTop + 1;
    let low = 0;
    let high = frames.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (frames[middle].offsetTop <= top) low = middle;
      else high = middle - 1;
    }
    const frame = frames[low];
    if (!frame) return { page: 0, fraction: 0 };
    return { page: low, fraction: Math.max(0, top - frame.offsetTop) / Math.max(1, frame.offsetHeight) };
  }

  scrollToFrame(page, fraction = 0) {
    const frame = this.frames?.[page];
    if (!frame) return;
    stage.scrollTop = frame.offsetTop + fraction * frame.offsetHeight;
  }

  transitionNode() {
    const next = this.neighbour(1);
    const card = el("div", { class: "transition-card" },
      el("small", { text: "Terminado" }),
      el("strong", { text: this.chapter?.name || "" }),
      el("small", { text: next ? "Siguiente" : "No hay más capítulos" }),
      next ? el("strong", { text: next.name }) : el("span", { text: "Has llegado al último capítulo disponible." }),
      this.gapNote(this.chapter, next),
      next ? el("button", { class: "btn btn-primary", type: "button", text: "Continuar", onclick: () => this.goChapter(1) })
        : el("button", { class: "btn", type: "button", text: "Volver a la ficha", onclick: () => closeReader() }));
    return el("div", { class: "transition-page", dataset: { transition: "next" } }, card);
  }

  gapNote(current, next) {
    if (!current || !next || !(current.number > 0) || !(next.number > 0)) return null;
    const missing = Math.floor(next.number) - Math.floor(current.number) - 1;
    return missing > 0 ? el("span", { class: "gap", text: "Faltan " + missing + (missing === 1 ? " capítulo" : " capítulos") + " entre ambos." }) : null;
  }

  showTransition(direction) {
    this.atTransition = direction;
    this.pageToken = Symbol("transition");
    const other = this.neighbour(direction);
    if (direction > 0) {
      fill(stage, this.transitionNode());
    } else {
      fill(stage, el("div", { class: "transition-page" }, el("div", { class: "transition-card" },
        el("small", { text: "Actual" }), el("strong", { text: this.chapter.name }),
        el("small", { text: other ? "Anterior" : "No hay capítulo anterior" }),
        other ? el("strong", { text: other.name }) : null,
        this.gapNote(other, this.chapter),
        other ? el("button", { class: "btn", type: "button", text: "Ir al anterior", onclick: () => this.goChapter(-1, true) }) : null)));
    }
    if (direction > 0) this.markIfFinished(this.pages.length - 1);
  }

  /* ---------------- navigation ---------------- */
  next() {
    if (!this.pages.length) return;
    if (PAGED.has(this.mode)) {
      if (this.atTransition === 1) return this.goChapter(1);
      if (this.atTransition === -1) return this.renderPaged(0);
      const last = this.spread[this.spread.length - 1];
      if (last + 1 >= this.pages.length) return this.showTransition(1);
      return this.renderPaged(last + 1);
    }
    stage.scrollBy({ top: stage.clientHeight * 0.85, behavior: this.settings.animate ? "smooth" : "auto" });
  }

  previous() {
    if (!this.pages.length) return;
    if (PAGED.has(this.mode)) {
      if (this.atTransition === -1) return this.goChapter(-1, true);
      if (this.atTransition === 1) return this.renderPaged(this.pages.length - 1, true);
      if (this.spread[0] === 0) return this.showTransition(-1);
      return this.renderPaged(this.spread[0] - 1, true);
    }
    stage.scrollBy({ top: -stage.clientHeight * 0.85, behavior: this.settings.animate ? "smooth" : "auto" });
  }

  goTo(page) {
    if (!this.pages.length) return;
    page = Math.max(0, Math.min(page, this.pages.length - 1));
    if (PAGED.has(this.mode)) this.renderPaged(page);
    else this.scrollToFrame(page, 0);
  }

  goChapter(step, fromEnd = false) {
    const target = this.neighbour(step);
    if (!target) {
      flash(step > 0 ? "No hay capítulo siguiente" : "No hay capítulo anterior");
      return;
    }
    this.load(target.id, fromEnd ? -1 : 0);
  }

  // Near the end of a chapter, fetch the next one's page list and first pages (like Mihon),
  // so moving on does not wait.
  prefetchNext() {
    const next = this.neighbour(1);
    if (!next || !this.pages.length || this.index < this.pages.length - 3) return;
    if (this.upcoming?.id === next.id || this.fetchingNext === next.id) return;
    this.fetchingNext = next.id;
    this.api.get("pages", { chapter: next.id }, this.abort.signal).then((data) => {
      if (this.fetchingNext !== next.id || this.abort.signal.aborted) return;
      const cache = this.newCache(data.pages);
      for (let page = 0; page < Math.min(3, data.pages.length); page++) cache.get(page);
      this.upcoming?.cache?.clear();
      this.upcoming = { id: next.id, data, cache };
    }, () => {}).finally(() => { if (this.fetchingNext === next.id) this.fetchingNext = null; });
  }

  pageChanged(record = true) {
    let page = this.index;
    if (!PAGED.has(this.mode) && this.frames) page = this.stripPosition().page;
    this.index = page;
    this.prefetchNext();
    // Turning the page while reading puts the bars away, as in Mihon.
    if (record && page !== this.lastShownPage && root.dataset.menu === "shown" && this.settings.autoHideMenu && !this.menuBusy()) this.setMenu(false);
    this.lastShownPage = page;
    const shown = PAGED.has(this.mode) ? this.spread.map((value) => value + 1).join("-") : String(page + 1);
    byId("reader-page-now").textContent = shown;
    slider.value = String(page + 1);
    pageNumber.textContent = shown + " / " + this.pages.length;
    const last = PAGED.has(this.mode) ? this.spread[this.spread.length - 1] : page;
    if (record) this.scheduleProgress(last);
  }

  scheduleProgress(page) {
    if (!this.chapter) return;
    this.pendingProgress = { chapter: this.chapter, page };
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flushProgress(), 700);
    this.markIfFinished(page);
  }

  markIfFinished(page) {
    if (!this.chapter || this.chapter.read || page < this.pages.length - 1) return;
    this.chapter.read = true;
    this.changed = true;
    this.pendingProgress = { chapter: this.chapter, page: this.pages.length - 1, finished: true };
    this.flushProgress();
  }

  flushProgress() {
    clearTimeout(this.saveTimer);
    const pending = this.pendingProgress;
    this.pendingProgress = null;
    if (!pending) return;
    const { chapter, page } = pending;
    const finished = Boolean(pending.finished || chapter.read && page >= this.pages.length - 1);
    if (!finished && chapter.savedPage === page) return;
    chapter.lastPageRead = page;
    chapter.lastReadAt = Math.floor(Date.now() / 1000);
    this.changed = true;
    if (finished && chapter.downloaded && this.settings.deleteAfterRead) (this.finishedDownloads ||= new Set()).add(chapter.id);
    saveChain = saveChain.then(() => this.api.post("progress", { chapter: chapter.id, page, finished }))
      .then(() => { chapter.savedPage = page; }, (error) => {
        if (!this.pendingProgress) this.pendingProgress = pending;
        this.toast("No se guardó el progreso: " + error.message, true);
      });
  }

  /* ---------------- look & zoom ---------------- */
  applyLook() {
    root.dataset.bg = this.settings.background;
    root.dataset.dir = this.mode === "rtl" ? "rtl" : "ltr";
    root.dataset.pageNumber = this.settings.pageNumber ? "on" : "off";
    byId("reader-mode-label").textContent = MODES[this.mode];
    byId("reader-zoom-label").textContent = PAGED.has(this.mode) ? FITS[this.settings.fit] : "Ancho " + Math.round(this.settings.webtoonWidth * this.zoom) + " %";
    this.updateChapterButtons();
  }

  applyZoom() {
    const holder = stage.querySelector(".paged");
    if (holder) {
      holder.style.zoom = String(this.zoom);
    }
    if (this.strip) {
      const anchor = this.stripPosition();
      this.strip.style.setProperty("--strip-w", Math.min(100, Math.round(this.settings.webtoonWidth * this.zoom)) + "%");
      this.scrollToFrame(anchor.page, anchor.fraction);
    }
    byId("reader-zoom-label").textContent = PAGED.has(this.mode)
      ? FITS[this.settings.fit] + (this.zoom !== 1 ? " · " + Math.round(this.zoom * 100) + " %" : "")
      : "Ancho " + Math.min(100, Math.round(this.settings.webtoonWidth * this.zoom)) + " %";
  }

  setZoom(value) {
    this.zoom = Math.max(0.5, Math.min(4, Math.round(value * 100) / 100));
    this.applyZoom();
    this.centerX();
    flash(Math.round(this.zoom * 100) + " %");
  }

  centerX() { stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2; }

  setMode(mode, persist = true) {
    const page = this.index;
    const crop = this.cache?.crop();
    this.mode = mode;
    this.zoom = 1;
    this.applyLook();
    if (this.cache && this.cache.crop() !== crop) { this.cache.clear(); this.upcoming?.cache?.clear(); this.upcoming = null; }
    if (this.pages.length) this.render(page);
    if (persist) this.onMode?.(mode);
    flash(MODES[mode]);
    if (!sheet.hidden) this.renderSheet();
  }

  newCache(pages) {
    // Webtoon strips only lose their side margins: the gaps between panels are part of the pacing.
    return new PageCache(pages, () => PAGED.has(this.mode) ? (this.settings.cropBorders ? "all" : false)
      : (this.settings.cropBordersWebtoon ? "sides" : false));
  }

  // Pages already loaded keep the old crop: drop them and draw the current page again.
  reloadPages() {
    if (!this.pages?.length) return;
    this.cache.clear();
    this.upcoming?.cache?.clear();
    this.upcoming = null;
    this.render(this.index);
  }

  updateSetting(key, value) {
    const before = { ...this.settings };
    this.settings[key] = value;
    if (this.own && SERIES_KEYS.includes(key)) {
      this.own[key] = value;
      this.onOwn?.({ ...this.own });
    } else {
      this.global[key] = value;
      this.onSettings?.({ [key]: value });
    }
    this.settingsChanged(before, key);
  }

  // Switches between this title's own settings and the general ones.
  setOwn(enabled) {
    const before = { ...this.settings };
    if (enabled) {
      this.own = pickSeries(this.settings);       // start from what is on screen now
      this.onOwn?.({ ...this.own });
      this.renderSheet();
      return;
    }
    this.own = null;
    this.onOwn?.(null);
    this.settings = { ...this.global };
    const changed = SERIES_KEYS.filter((key) => before[key] !== this.settings[key]);
    if (!changed.length) { this.renderSheet(); return; }
    this.settingsChanged(before, ...changed);
  }

  settingsChanged(before, ...keys) {
    if (keys.includes("fit")) this.zoom = 1;
    this.applyLook();
    const crop = PAGED.has(this.mode) ? "cropBorders" : "cropBordersWebtoon";
    if (keys.includes(crop) && before[crop] !== this.settings[crop]) { this.reloadPages(); this.renderSheet(); return; }
    if (keys.some((key) => ["fit", "doublePage", "doubleOffset"].includes(key)) && PAGED.has(this.mode) && this.pages.length) this.renderPaged(this.index);
    if (keys.includes("webtoonWidth")) this.applyZoom();
    this.renderSheet();
  }


  /* ---------------- menu & sheet ---------------- */
  setMenu(shown) {
    root.dataset.menu = shown ? "shown" : "hidden";
    if (!shown) sheet.hidden = true;
    this.scheduleHide();
  }

  // Like Mihon, the bars get out of the way: they hide after a few idle seconds, but never
  // while the pointer is on them, a control has keyboard focus, or the settings sheet is open.
  menuBusy() {
    const bars = [byId("reader-top"), byId("reader-bottom")];
    return !sheet.hidden || bars.some((bar) => bar.matches(":hover") || bar.querySelector(":focus-visible"));
  }

  scheduleHide() {
    clearTimeout(this.hideTimer);
    if (root.dataset.menu !== "shown" || !this.settings.autoHideMenu) return;
    this.hideTimer = setTimeout(() => {
      if (root.hidden || root.dataset.menu !== "shown") return;
      if (this.menuBusy()) this.scheduleHide();
      else this.setMenu(false);
    }, 3000);
  }

  toggleMenu() { this.setMenu(root.dataset.menu !== "shown"); }

  renderSheet() {
    if (sheet.hidden) return;
    const chips = (values, current, pick) => el("div", { class: "chips" }, Object.entries(values).map(([value, label]) =>
      el("button", { type: "button", class: "chip", "aria-pressed": String(value === String(current)), text: label, onclick: () => pick(value) })));
    const toggle = (label, key, note) => {
      const input = el("input", { type: "checkbox", class: "switch", "aria-label": label });
      input.checked = Boolean(this.settings[key]);
      input.addEventListener("change", () => this.updateSetting(key, input.checked));
      return el("label", { class: "setting" }, el("span", {}, el("strong", { text: label }), note ? el("small", { text: note }) : null), input);
    };
    const width = el("input", { type: "range", min: "30", max: "100", step: "5", value: String(this.settings.webtoonWidth), "aria-label": "Ancho de la tira" });
    width.addEventListener("input", () => this.updateSetting("webtoonWidth", Number(width.value)));
    const own = el("input", { type: "checkbox", class: "switch", "aria-label": "Ajustes propios para este título" });
    own.checked = Boolean(this.own);
    own.addEventListener("change", () => this.setOwn(own.checked));
    fill(sheet, 
      el("label", { class: "setting own-settings" }, el("span", {},
        el("strong", { text: "Ajustes propios para este título" }),
        el("small", { text: this.own ? "Ajuste, doble página, recorte y fondo se guardan solo para este título." : "Desactivado: usa los ajustes generales del lector." })), own),
      el("h3", { text: "Modo de lectura · este título" }),
      chips(MODES, this.mode, (mode) => this.setMode(mode)),
      PAGED.has(this.mode) ? [
        el("h3", { text: "Ajuste de página" }),
        chips(FITS, this.settings.fit, (fit) => this.updateSetting("fit", fit)),
        this.mode !== "vertical" ? toggle("Doble página", "doublePage", "Muestra dos páginas cuando ambas son verticales.") : null,
        this.mode !== "vertical" && this.settings.doublePage ? toggle("Portada sola", "doubleOffset", "Desplaza los pares para que la primera página vaya sola.") : null,
        toggle("Recortar bordes", "cropBorders", "Quita los márgenes blancos o negros de las páginas escaneadas."),
      ] : [
        el("h3", { text: "Ancho de la tira · " + this.settings.webtoonWidth + " %" }), width,
        toggle("Recortar bordes", "cropBordersWebtoon", "Quita los márgenes laterales blancos o negros."),
      ],
      el("h3", { text: "Fondo" }),
      chips({ black: "Negro", gray: "Gris", white: "Blanco" }, this.settings.background, (value) => this.updateSetting("background", value)),
      el("h3", { text: "General" }),
      toggle("Número de página", "pageNumber"),
      toggle("Zonas de toque", "tapZones", "Clic en las zonas para pasar página; el resto abre el menú."),
      this.settings.tapZones ? [el("h3", { text: "Distribución de zonas" }),
        chips(TAP_LAYOUTS, TAP_LAYOUTS[this.settings.tapLayout] ? this.settings.tapLayout : "auto", (value) => { this.updateSetting("tapLayout", value); this.showTapGuide(); })] : null,
      toggle("Ocultar controles solos", "autoHideMenu", "Desaparecen tras 3 s sin usarlos o al pasar de página."),
      toggle("Invertir zonas", "invertTaps"),
      toggle("Animar desplazamiento", "animate"),
      el("button", { type: "button", class: "btn", text: "Ver zonas de toque", onclick: () => this.showTapGuide() }),
    );
  }

  // "Automático": the L layout for vertical readers, sides for paged ones (Mihon's defaults).
  tapLayout() {
    const layout = TAP_LAYOUTS[this.settings.tapLayout] ? this.settings.tapLayout : "auto";
    if (layout !== "auto") return layout;
    return !PAGED.has(this.mode) || this.mode === "vertical" ? "l" : "sides";
  }

  // Draws the active layout on a 3 x 3 grid for a moment.
  showTapGuide() {
    const layout = this.tapLayout();
    const names = { "-1": ["prev", "Anterior"], 0: ["menu-zone", "Menú"], 1: ["next", "Siguiente"] };
    const cells = [];
    for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
      const x = (col + 0.5) / 3, y = (row + 0.5) / 3;
      let zone = tapZone(layout, this.mode === "rtl" ? 1 - x : x, y);
      if (this.settings.invertTaps) zone = -zone;
      const [kind, label] = names[zone];
      cells.push(el("div", { class: kind, text: label }));
    }
    const guide = el("div", { class: "tap-guide" }, cells);
    root.append(guide);
    setTimeout(() => guide.remove(), 1800);
  }

  /* ---------------- input ---------------- */
  on(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    this.listeners.push(() => target.removeEventListener(type, handler, options));
  }

  bindControls() {
    this.on(byId("reader-back"), "click", () => closeReader());
    this.on(byId("reader-fullscreen"), "click", () => toggleFullscreen());
    this.on(byId("reader-bookmark"), "click", () => this.toggleBookmark());
    this.on(byId("reader-prev-ch"), "click", () => this.goChapter(this.mode === "rtl" ? 1 : -1));
    this.on(byId("reader-next-ch"), "click", () => this.goChapter(this.mode === "rtl" ? -1 : 1));
    this.on(byId("reader-mode-btn"), "click", () => this.openSheet());
    this.on(byId("reader-zoom-btn"), "click", () => this.openSheet());
    this.on(byId("reader-settings-btn"), "click", () => this.openSheet());
    this.on(slider, "input", () => this.goTo(Number(slider.value) - 1));
    this.on(stage, "scroll", () => {
      if (!PAGED.has(this.mode) && this.frames) {
        const page = this.stripPosition().page;
        if (page !== this.index) this.pageChanged();
        const end = stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 4;
        if (end) this.markIfFinished(this.pages.length - 1);
      }
    }, { passive: true });
    this.on(stage, "wheel", (event) => this.wheel(event), { passive: false });
    this.on(stage, "pointerdown", (event) => this.pointerDown(event));
    this.on(document, "keydown", (event) => this.key(event));
    this.on(root, "mousemove", () => this.wakeCursor());
    // Moving over the bars or using them keeps them up a little longer.
    for (const bar of [byId("reader-top"), byId("reader-bottom")]) {
      this.on(bar, "pointermove", () => this.scheduleHide());
      this.on(bar, "pointerleave", () => this.scheduleHide());
      this.on(bar, "keydown", () => this.scheduleHide());
    }
    this.on(document, "fullscreenchange", () => byId("reader-fullscreen").setAttribute("aria-pressed", String(Boolean(document.fullscreenElement))));
    this.on(window, "resize", () => { if (this.strip) this.applyZoom(); });
  }

  openSheet() {
    sheet.hidden = !sheet.hidden;
    this.renderSheet();
  }

  async toggleBookmark() {
    const chapter = this.chapter;
    if (!chapter) return;
    const value = !chapter.bookmarked;
    try {
      await this.api.post("chapters", { ids: [chapter.id], bookmarked: value });
      chapter.bookmarked = value;
      this.changed = true;
      if (this.chapter === chapter) byId("reader-bookmark").setAttribute("aria-pressed", String(value));
      flash(value ? "Capítulo marcado" : "Marcador quitado");
    } catch (error) {
      this.toast(error.message, true);
    }
  }

  wakeCursor() {
    root.dataset.cursor = "shown";
    clearTimeout(this.cursorTimer);
    this.cursorTimer = setTimeout(() => { if (root.dataset.menu === "hidden") root.dataset.cursor = "hidden"; }, 2200);
  }

  wheel(event) {
    if (event.ctrlKey) {
      event.preventDefault();
      this.setZoom(this.zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1));
      return;
    }
    if (!PAGED.has(this.mode)) {
      // At the end of the strip, keep scrolling to continue with the next chapter.
      const end = stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 2;
      const start = stage.scrollTop <= 0;
      if ((end && event.deltaY > 0) || (start && event.deltaY < 0)) {
        this.wheelDebt += event.deltaY;
        if (Math.abs(this.wheelDebt) > 600) {
          const step = this.wheelDebt > 0 ? 1 : -1;
          this.wheelDebt = 0;
          if (this.neighbour(step)) this.goChapter(step, step < 0);
        } else if (Math.abs(this.wheelDebt) > 150) {
          flash(event.deltaY > 0 ? "Sigue para el siguiente capítulo" : "Sigue para el capítulo anterior");
        }
      } else {
        this.wheelDebt = 0;
      }
      return;
    }
    const scrollable = stage.scrollHeight > stage.clientHeight + 2;
    const atBottom = stage.scrollTop + stage.clientHeight >= stage.scrollHeight - 2;
    const atTop = stage.scrollTop <= 0;
    if (scrollable && ((event.deltaY > 0 && !atBottom) || (event.deltaY < 0 && !atTop))) {
      this.wheelDebt = 0;
      return;
    }
    event.preventDefault();
    this.wheelDebt += event.deltaY;
    if (Math.abs(this.wheelDebt) < 60) return;
    const forward = this.wheelDebt > 0;
    this.wheelDebt = 0;
    const now = performance.now();
    if (now - (this.lastWheelTurn || 0) < 220) return;
    this.lastWheelTurn = now;
    if (forward) this.next();
    else this.previous();
  }

  pointerDown(event) {
    if (event.button !== 0 || event.target.closest("button, input, a")) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const left = stage.scrollLeft;
    const top = stage.scrollTop;
    let dragged = false;
    const move = (moveEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!dragged && Math.hypot(dx, dy) > 6) dragged = true;
      if (dragged) {
        stage.scrollLeft = left - dx;
        stage.scrollTop = top - dy;
      }
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", stop);
      this.stopDrag = null;
    };
    const up = (upEvent) => {
      stop();
      if (!dragged) this.tap(upEvent);
    };
    this.stopDrag?.();
    this.stopDrag = stop;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", stop);
  }

  tap(event) {
    if (!sheet.hidden) {
      sheet.hidden = true;
      return;
    }
    const rect = stage.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    if (!this.settings.tapZones) return this.toggleMenu();
    let zone = tapZone(this.tapLayout(), this.mode === "rtl" ? 1 - x : x, y);
    if (this.settings.invertTaps) zone = -zone;
    if (zone === 0) return this.toggleMenu();
    if (root.dataset.menu === "shown") this.setMenu(false);
    if (zone > 0) this.next();
    else this.previous();
  }

  key(event) {
    if (event.defaultPrevented || event.altKey || event.metaKey) return;
    if (event.target.closest("input[type=text], input[type=search], textarea, select")) return;
    if (event.target.closest("input[type=range]") && /^(Arrow|Home|End|Page)/.test(event.key)) return;
    if (event.target.closest("button, a, input[type=checkbox]") && (event.key === "Enter" || event.key === " ")) return;
    const rtl = this.mode === "rtl";
    const paged = PAGED.has(this.mode);
    const map = {
      ArrowRight: () => paged ? (rtl ? this.previous() : this.next()) : null,
      ArrowLeft: () => paged ? (rtl ? this.next() : this.previous()) : null,
      ArrowDown: () => paged ? (this.mode === "vertical" || !this.canScroll(1) ? this.next() : stage.scrollBy(0, 80)) : stage.scrollBy({ top: 90 }),
      ArrowUp: () => paged ? (this.mode === "vertical" || !this.canScroll(-1) ? this.previous() : stage.scrollBy(0, -80)) : stage.scrollBy({ top: -90 }),
      PageDown: () => this.next(),
      PageUp: () => this.previous(),
      " ": () => event.shiftKey ? this.previous() : this.next(),
      Home: () => this.goTo(0),
      End: () => this.goTo(this.pages.length - 1),
      "[": () => this.goChapter(-1),
      "]": () => this.goChapter(1),
      f: () => toggleFullscreen(),
      F11: () => toggleFullscreen(),
      m: () => this.toggleMenu(),
      Enter: () => this.toggleMenu(),
      b: () => this.toggleBookmark(),
      d: () => paged && this.mode !== "vertical" && this.updateSetting("doublePage", !this.settings.doublePage),
      "+": () => this.setZoom(this.zoom * 1.15),
      "=": () => this.setZoom(this.zoom * 1.15),
      "-": () => this.setZoom(this.zoom / 1.15),
      "0": () => this.setZoom(1),
      Escape: () => {
        if (!sheet.hidden) sheet.hidden = true;
        else if (document.fullscreenElement) document.exitFullscreen();
        else closeReader();
      },
    };
    const action = map[event.key.length === 1 ? event.key.toLowerCase() : event.key] || map[event.key];
    if (!action || (event.ctrlKey && !["+", "-", "=", "0"].includes(event.key))) return;
    event.preventDefault();
    action();
  }

  canScroll(direction) {
    return direction > 0
      ? stage.scrollTop + stage.clientHeight < stage.scrollHeight - 2
      : stage.scrollTop > 0;
  }

  destroy(silent) {
    this.flushProgress();
    this.loading = null;
    this.pageToken = null;
    this.abort.abort();
    this.listeners.forEach((remove) => remove());
    this.stopDrag?.();
    this.teardownStrip();
    this.dropFinished(null);
    this.cache?.clear();
    this.upcoming?.cache?.clear();
    this.upcoming = null;
    clearTimeout(this.hideTimer);
    clearTimeout(this.cursorTimer);
    fill(stage);
    sheet.hidden = true;
    root.hidden = true;
    byId("app").inert = false;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    if (!silent) this.onClose?.({ changed: this.changed, chapter: this.chapter });
  }
}

// Progress writes are serialized: a late, older write can never overwrite a newer one, and a
// chapter is never re-read from the engine while a write for it is still in flight.
let saveChain = Promise.resolve();
export function progressSettled() { return saveChain; }

export function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen().catch(() => flash("Pantalla completa no disponible"));
}
