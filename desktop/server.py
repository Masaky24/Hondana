# SPDX-License-Identifier: MPL-2.0
"""Local desktop UI and a limited bridge to the owned Suwayomi process."""

from argparse import ArgumentParser
from collections import OrderedDict
from contextlib import contextmanager
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import base64
import os
from pathlib import Path
import re
import secrets
import shutil
from socket import SHUT_RDWR
import sys
from tempfile import SpooledTemporaryFile
from threading import Condition, Event, Lock, Thread
from urllib.parse import parse_qs, quote, urlsplit

from desktop.engine import Engine
from desktop.backup import MAX_BACKUP, Backups
from desktop.export_book import Exporter
from desktop.import_book import cover_jpeg, import_chapter, import_series_chapter, write_series_cover
from tools.verify_suwayomi import HOST, GraphQLError, SuwayomiApi


APP_ROOT = Path(__file__).resolve().parent
ASSETS = {
    "": ("index.html", "text/html; charset=utf-8"),
    "app.js": ("app.js", "text/javascript; charset=utf-8"),
    "reader.js": ("reader.js", "text/javascript; charset=utf-8"),
    "styles.css": ("styles.css", "text/css; charset=utf-8"),
    "icon.svg": ("icon.svg", "image/svg+xml"),
}
IMAGE_TYPES = {"image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp"}


def image_kind(head):
    """Image type from the first bytes. Suwayomi labels cached covers "image/jpg" and some sources
    lie about the type, so the bytes decide; anything that is not a known image is refused."""
    if head.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if head[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "image/webp"
    if head[4:8] == b"ftyp" and head[8:12] in (b"avif", b"avis"):
        return "image/avif"
    if head[:2] == b"BM":
        return "image/bmp"
    return None


class _Prefixed:
    """A readable stream that first returns bytes already read from the real one."""
    def __init__(self, head, rest):
        self.head, self.rest = head, rest

    def read(self, size=-1):
        if self.head:
            if size is None or size < 0:
                data, self.head = self.head + self.rest.read(), b""
                return data
            data, self.head = self.head[:size], self.head[size:]
            return data
        return self.rest.read(size)
MAX_IMAGE = 32 * 1024 * 1024
MAX_JSON_BODY = 64 * 1024
KEIYOUSHI = "https://github.com/keiyoushi/extensions/raw/repo/index.pb"
IMAGE_BLOCK = 64 * 1024
MAX_ACTIVE_REQUESTS = 16
INT_LIMIT = 2**31 - 1
LONG_LIMIT = 2**63 - 1
SETTINGS_KEY = "yomu.ajustes"
COVER_META = "yomu.portada"
COVER_PIECE = 4000
META_KEYS = {"yomu.lector", "yomu.capitulos"}
ENGINE_EXCEPTIONS = (RuntimeError, OSError, http.client.HTTPException, KeyError, TypeError)

CHAPTER_FIELDS = """id name chapterNumber scanlator uploadDate fetchedAt sourceOrder pageCount
    isRead isBookmarked isDownloaded lastPageRead lastReadAt"""
LIBRARY_FIELDS = """id title thumbnailUrl unreadCount downloadCount inLibraryAt status author
    sourceId source { displayName } categories { nodes { id } }
    latestReadChapter { lastReadAt } latestFetchedChapter { fetchedAt }
    latestUploadedChapter { uploadDate } chapters { totalCount }"""


def motor_error(error, route):
    detail = str(error).partition("\n")[0].casefold()
    if route in ("client/search", "client/global") and isinstance(error, GraphQLError) and "no search" in detail:
        return 501, "search_unsupported", "Esta fuente no admite búsqueda por título. Abre su catálogo."
    # "Collection is empty" is not mapped: a real chapter whose source returns no pages says the same.
    if isinstance(error, GraphQLError) and "wrongly returned a null value" in detail:
        # Suwayomi reports unknown manga/chapter ids this way.
        return 404, "not_found", "Ese elemento ya no existe. Vuelve a la lista y ábrelo de nuevo."
    if isinstance(error, TimeoutError) or any(text in detail for text in ("timed out", "timeout")):
        return 504, "timeout", "La solicitud superó el tiempo de espera. Intenta de nuevo."
    if isinstance(error, (ConnectionError, http.client.RemoteDisconnected)):
        return 503, "engine_unavailable", "Se perdió la conexión con Suwayomi. Vuelve a abrir Yomu-Mihon."
    if isinstance(error, GraphQLError) and "cloudflare bypass currently disabled" in detail:
        return 403, "source_cloudflare", ("La fuente pide una verificación de Cloudflare. Usa «Abrir verificación», "
                                          "complétala en la ventana que se abre y luego vuelve a intentar.")
    if isinstance(error, GraphQLError) and any(text in detail for text in (
        "http error 403", "http error 451", "access denied",
    )):
        return 403, "source_access", "La fuente restringe esta solicitud. Prueba otra fuente disponible."
    if any(text in detail for text in ("cef", "webview", "chromium")):
        return 502, "engine_webview", "El visor web de Suwayomi no está listo. Intenta abrir el capítulo de nuevo."
    if isinstance(error, GraphQLError) and any(text in detail for text in (
        "failed to connect", "connection refused", "unknownhost", "unable to resolve host", "connection reset",
    )):
        return 502, "source_connection", "Suwayomi no pudo conectarse a la fuente. Comprueba Internet e intenta de nuevo."
    return 502, "engine_error", "Suwayomi no pudo completar la operación. Intenta de nuevo."


def prepare_demo(directory):
    destination = directory / "local" / "La estación de lluvia" / "Capítulo 01"
    marker = directory / ".demo-creada"
    if marker.exists():
        return
    destination.mkdir(parents=True, exist_ok=True)
    for page in (APP_ROOT / "demo").glob("*.png"):
        try:
            image = (destination / page.name).open("xb")
        except FileExistsError:
            continue
        with image, page.open("rb") as original:
            shutil.copyfileobj(original, image)
    marker.touch()


def bounded_id(value, limit=INT_LIMIT, minimum=None):
    if isinstance(value, bool):
        raise ValueError("Identificador inválido.")
    if isinstance(value, int):
        value = str(value)
    if not isinstance(value, str) or not re.fullmatch(r"-?[0-9]{1,19}", value):
        raise ValueError("Identificador inválido.")
    number = int(value)
    low = -limit - 1 if minimum is None else minimum
    if not low <= number <= limit:
        raise ValueError("Identificador inválido.")
    return number


def id_list(values, limit=2000):
    if not isinstance(values, list) or not 1 <= len(values) <= limit:
        raise ValueError("Selecciona entre 1 y 2000 elementos.")
    return [bounded_id(value, minimum=1) for value in values]


def strict_bool(value, name, default=None):
    if value is None and default is not None:
        return default
    if not isinstance(value, bool):
        raise ValueError(f"El campo «{name}» debe ser verdadero o falso.")
    return value


def as_int(value):
    try:
        return int(value or 0)
    except (TypeError, ValueError):
        return 0


class ReaderApi:
    def __init__(self, port, prefix, temp_dir):
        self.engine = SuwayomiApi(port)
        self.prefix = prefix
        self.covers_dir = Path(temp_dir).parent / "portadas"
        self.local_seen = None
        self.pages = OrderedDict()
        self.icons = {}
        self.lock = Lock()
        self.temp_dir = temp_dir

    # ----- shared helpers -------------------------------------------------
    def cover_for(self, manga):
        thumbnail = manga.pop("thumbnailUrl", None)
        manga_id = manga.get("id")
        custom = self.custom_cover_path(manga_id) if isinstance(manga_id, int) else None
        if custom is not None and custom.exists():
            # The version busts the browser cache when the user changes the cover.
            manga["cover"] = f"{self.prefix}client/cover?manga={manga_id}&v={custom.stat().st_mtime_ns}"
        elif thumbnail and manga_id and thumbnail.startswith(f"/api/v1/manga/{manga_id}/thumbnail"):
            manga["cover"] = f"{self.prefix}client/cover?manga={manga_id}"
        return manga

    # ----- custom covers ---------------------------------------------------
    def custom_cover_path(self, manga_id):
        return self.covers_dir / f"{int(manga_id)}.img"

    def set_custom_cover(self, manga_id, stream, size):
        if not 1 <= size <= 8 * 1024 * 1024:
            raise ValueError("La imagen debe pesar entre 1 byte y 8 MB.")
        data = stream.read(size)
        if len(data) != size:
            raise ValueError("La imagen llegó incompleta. Intenta de nuevo.")
        data = cover_jpeg(data)
        self.engine.graphql("query ($id: Int!) { manga(id: $id) { id } }", {"id": manga_id}, timeout=20)
        self.write_cover_file(manga_id, data)
        # A copy in the title's metadata travels inside .tachibk backups. The engine keeps at most
        # 4096 characters per value, so the image goes in numbered pieces plus a count.
        text = base64.b64encode(data).decode()
        pieces = [text[i:i + COVER_PIECE] for i in range(0, len(text), COVER_PIECE)]
        self.drop_cover_meta(manga_id)
        for index, piece in enumerate(pieces):
            self.put_meta(manga_id, f"{COVER_META}.{index}", piece)
        self.put_meta(manga_id, COVER_META, str(len(pieces)))
        return {"cover": self.cover_for({"id": manga_id})["cover"], "customCover": True}

    def put_meta(self, manga_id, key, value):
        self.engine.graphql(
            """mutation ($input: SetMangaMetaInput!) { setMangaMeta(input: $input) { meta { key } } }""",
            {"input": {"meta": {"mangaId": manga_id, "key": key, "value": value}}}, timeout=20)

    def drop_cover_meta(self, manga_id):
        metas = self.engine.graphql("query ($id: Int!) { manga(id: $id) { meta { key } } }",
                                    {"id": manga_id}, timeout=20)["manga"]["meta"]
        for meta in metas:
            if meta["key"] == COVER_META or meta["key"].startswith(COVER_META + "."):
                self.engine.graphql(
                    """mutation ($input: DeleteMangaMetaInput!) { deleteMangaMeta(input: $input) { meta { key } } }""",
                    {"input": {"mangaId": manga_id, "key": meta["key"]}}, timeout=20)

    def verify_url(self, source, manga, chapter=""):
        """The engine's own browser page (its Chromium), opened on the site that asks for a check.
        Cookies earned there stay in the engine, so the source works again afterwards."""
        if chapter:
            row = self.engine.graphql("query ($id: Int!) { chapter(id: $id) { manga { realUrl source { homeUrl } } } }",
                                      {"id": bounded_id(chapter)}, timeout=20)["chapter"]["manga"]
            target = row.get("realUrl") or (row.get("source") or {}).get("homeUrl")
        elif manga:
            row = self.engine.graphql("query ($id: Int!) { manga(id: $id) { realUrl source { homeUrl } } }",
                                      {"id": bounded_id(manga)}, timeout=20)["manga"]
            target = row.get("realUrl") or (row.get("source") or {}).get("homeUrl")
        else:
            row = self.engine.graphql("query ($id: LongString!) { source(id: $id) { homeUrl } }",
                                      {"id": str(bounded_id(source, LONG_LIMIT))}, timeout=20)["source"]
            target = row.get("homeUrl")
        parts = urlsplit(target or "")
        if parts.scheme not in ("http", "https") or not parts.netloc or len(target) > 2000:
            raise ValueError("Esta fuente no indica una dirección web para verificar.")
        return {"url": f"http://127.0.0.1:{self.engine.port}/api/v1/webview#" + quote(target, safe="")}

    def write_cover_file(self, manga_id, data):
        self.covers_dir.mkdir(exist_ok=True)
        target = self.custom_cover_path(manga_id)
        partial = target.with_suffix(".part")
        partial.write_bytes(data)
        os.replace(partial, target)

    def restore_covers(self):
        """After a restore, rebuild cover files from the copies kept in title metadata."""
        restored = 0
        holders = [row["id"] for _offset, row in self.pages_of("mangas", "condition: {inLibrary: true}",
                                                                  "id meta { key }")
                   if any(meta["key"] == COVER_META for meta in row["meta"])]
        for manga_id in holders:
            metas = self.engine.graphql("query ($id: Int!) { manga(id: $id) { meta { key value } } }",
                                        {"id": manga_id}, timeout=20)["manga"]["meta"]
            values = {meta["key"]: meta["value"] for meta in metas}
            try:
                count = int(values.get(COVER_META, ""))
                if not 0 < count <= 200:
                    continue
                data = base64.b64decode("".join(values[f"{COVER_META}.{i}"] for i in range(count)), validate=True)
                cover_jpeg(data)
            except (ValueError, OSError, KeyError):
                continue
            target = self.custom_cover_path(manga_id)
            if not target.exists() or target.read_bytes() != data:
                self.write_cover_file(manga_id, data)
                restored += 1
        return restored

    def reset_custom_cover(self, manga_id):
        self.custom_cover_path(manga_id).unlink(missing_ok=True)
        self.drop_cover_meta(manga_id)
        data = self.engine.graphql("query ($id: Int!) { manga(id: $id) { id thumbnailUrl } }",
                                   {"id": manga_id}, timeout=20)["manga"]
        return {"cover": self.cover_for(data).get("cover"), "customCover": False}

    @contextmanager
    def custom_cover(self, path):
        with path.open("rb") as handle:
            head = handle.read(16)
            kind = image_kind(head)
            if kind is None:
                raise RuntimeError("La portada guardada no es una imagen válida.")
            handle.seek(0)
            yield handle, kind, path.stat().st_size

    @staticmethod
    def chapter_row(chapter):
        return {
            "id": chapter["id"],
            "name": chapter["name"],
            "number": chapter.get("chapterNumber"),
            "scanlator": chapter.get("scanlator") or "",
            "uploadDate": as_int(chapter.get("uploadDate")),
            "fetchedAt": as_int(chapter.get("fetchedAt")),
            "sourceOrder": chapter.get("sourceOrder", 0),
            "pageCount": chapter.get("pageCount", -1),
            "read": chapter.get("isRead", False),
            "bookmarked": chapter.get("isBookmarked", False),
            "downloaded": chapter.get("isDownloaded", False),
            "lastPageRead": chapter.get("lastPageRead", 0),
            "lastReadAt": as_int(chapter.get("lastReadAt")),
        }

    # ----- sources and catalogs --------------------------------------------
    def sources(self):
        rows = self.engine.graphql(
            "{ sources { nodes { id displayName name lang iconUrl supportsLatest } } }"
        )["sources"]["nodes"]
        result = []
        with self.lock:
            for row in rows:
                source_id = str(row["id"])
                icon = row.get("iconUrl") or ""
                entry = {
                    "id": source_id,
                    "name": "Archivos locales" if source_id == "0" else row["displayName"],
                    "title": "Archivos locales" if source_id == "0" else row["name"],
                    "lang": row.get("lang") or "",
                    "latest": bool(row.get("supportsLatest")),
                }
                if re.fullmatch(r"/api/v1/extension/icon/[A-Za-z0-9_.\-]{1,200}", icon):
                    self.icons[source_id] = icon
                    entry["icon"] = f"{self.prefix}client/icon?source={source_id}"
                result.append(entry)
        return result

    def local_signature(self):
        """Names and change times of the series folders: if equal to the last scan, nothing changed."""
        folder = self.covers_dir.parent / "local"
        try:
            return tuple(sorted((entry.name, entry.stat().st_mtime_ns) for entry in os.scandir(folder) if entry.is_dir()))
        except OSError:
            return ()

    def local_titles(self, query=None):
        """The local source answers with every series at once and rereads all folders each time
        (about 11 s for 230 series). Serve the engine's stored list unless the folders changed."""
        signature = self.local_signature()
        if signature != self.local_seen:
            folder = self.covers_dir.parent / "local"
            for name, _stamp in signature:
                write_series_cover(folder / name)
            signature = self.local_signature()
            self.engine.graphql(
                """mutation ($input: FetchSourceMangaInput!) { fetchSourceManga(input: $input) { hasNextPage } }""",
                {"input": {"source": "0", "type": "POPULAR", "page": 1}}, timeout=600)
            self.local_seen = signature
        present = {name for name, _stamp in signature}
        rows = [row for _offset, row in self.pages_of("mangas", 'condition: {sourceId: "0"}',
                                                       "id title url thumbnailUrl inLibrary", size=500)
                if row["url"] in present]
        if query:
            needle = query.casefold()
            rows = [row for row in rows if needle in row["title"].casefold()]
        rows.sort(key=lambda row: row["title"].casefold())
        for row in rows:
            row.pop("url", None)
            self.cover_for(row)
        return {"mangas": rows, "hasNextPage": False}

    def titles(self, source, page=1, query=None, kind="POPULAR"):
        if str(source) == "0":
            return self.local_titles(query) if page == 1 else {"mangas": [], "hasNextPage": False}
        result = self.engine.graphql(
            """mutation ($input: FetchSourceMangaInput!) {
                fetchSourceManga(input: $input) { mangas { id title thumbnailUrl inLibrary } hasNextPage }
            }""",
            {"input": {"source": source, "type": "SEARCH" if query is not None else kind,
                       "page": page, "query": query}}, timeout=45,
        )["fetchSourceManga"]
        for manga in result["mangas"]:
            self.cover_for(manga)
        return result

    # ----- library --------------------------------------------------------
    # ----- paging -------------------------------------------------------------
    # The engine client refuses answers over 2 MiB, so big collections are read in blocks.
    def pages_of(self, root, args, fields, size=200, start=0):
        """Yield (offset, node) for every node of a connection, one block at a time."""
        offset = start
        while True:
            query = ("query ($first: Int!, $offset: Int!) { " + root + "(" + args
                     + (", " if args else "") + "first: $first, offset: $offset) { nodes { "
                     + fields + " } pageInfo { hasNextPage } } }")
            block = self.engine.graphql(query, {"first": size, "offset": offset}, timeout=30)[root]
            for index, node in enumerate(block["nodes"]):
                yield offset + index, node
            if not block["pageInfo"]["hasNextPage"] or not block["nodes"]:
                return
            offset += len(block["nodes"])

    def library(self):
        categories = self.engine.graphql("{ categories { nodes { id name order default } } }",
                                         timeout=30)["categories"]["nodes"]
        mangas = []
        for _offset, row in self.pages_of("mangas", "condition: {inLibrary: true}, order: [{by: ID}]",
                                          LIBRARY_FIELDS):
            self.cover_for(row)
            mangas.append({
                "id": row["id"], "title": row["title"], "cover": row.get("cover"),
                "unread": row["unreadCount"], "downloaded": row["downloadCount"],
                "total": row["chapters"]["totalCount"],
                "inLibraryAt": as_int(row["inLibraryAt"]), "status": row["status"],
                "author": row.get("author") or "", "sourceId": str(row["sourceId"]),
                "source": (row.get("source") or {}).get("displayName") or "",
                "categories": [node["id"] for node in row["categories"]["nodes"]],
                "lastReadAt": as_int((row.get("latestReadChapter") or {}).get("lastReadAt")),
                "lastFetchedAt": as_int((row.get("latestFetchedChapter") or {}).get("fetchedAt")),
                "lastUploadAt": as_int((row.get("latestUploadedChapter") or {}).get("uploadDate")),
            })
        categories = sorted(categories, key=lambda row: row["order"])
        return {"categories": categories, "mangas": mangas}

    def set_in_library(self, manga, value):
        self.engine.graphql(
            """mutation ($input: UpdateMangaInput!) { updateManga(input: $input) { manga { id inLibrary } } }""",
            {"input": {"id": manga, "patch": {"inLibrary": bool(value)}}},
        )
        return {"inLibrary": bool(value)}

    def set_manga_categories(self, manga, categories):
        patch = {"clearCategories": True}
        if categories:
            patch["addToCategories"] = categories
        self.engine.graphql(
            """mutation ($input: UpdateMangaCategoriesInput!) {
                updateMangaCategories(input: $input) { manga { id } }
            }""", {"input": {"id": manga, "patch": patch}},
        )
        return {"categories": categories}

    def category(self, body):
        action = body.get("action")
        name = body.get("name")
        if action in ("create", "rename"):
            if not isinstance(name, str) or not 1 <= len(name.strip()) <= 64:
                raise ValueError("El nombre de la categoría debe tener entre 1 y 64 caracteres.")
            name = name.strip()
        if action == "create":
            self.engine.graphql(
                """mutation ($input: CreateCategoryInput!) { createCategory(input: $input) { category { id } } }""",
                {"input": {"name": name}},
            )
        elif action == "rename":
            self.engine.graphql(
                """mutation ($input: UpdateCategoryInput!) { updateCategory(input: $input) { category { id } } }""",
                {"input": {"id": bounded_id(body.get("id"), minimum=1), "patch": {"name": name}}},
            )
        elif action == "delete":
            self.engine.graphql(
                """mutation ($input: DeleteCategoryInput!) { deleteCategory(input: $input) { category { id } } }""",
                {"input": {"categoryId": bounded_id(body.get("id"), minimum=1)}},
            )
        elif action == "move":
            self.engine.graphql(
                """mutation ($input: UpdateCategoryOrderInput!) {
                    updateCategoryOrder(input: $input) { categories { id } }
                }""",
                {"input": {"id": bounded_id(body.get("id"), minimum=1),
                           "position": bounded_id(body.get("position"), 10000, minimum=1)}},
            )
        else:
            raise ValueError("Acción de categoría desconocida.")
        return self.library()["categories"]

    # ----- manga details --------------------------------------------------
    def manga(self, manga, refresh=False):
        query = """query ($id: Int!) { manga(id: $id) {
            id title author artist description genre status thumbnailUrl inLibrary initialized realUrl
            sourceId source { displayName } categories { nodes { id } } meta { key value }
            chapters { nodes { """ + CHAPTER_FIELDS + """ } } } }"""
        data = self.engine.graphql(query, {"id": manga}, timeout=20)["manga"]
        fetch_error = None
        if refresh or not data["initialized"] or not data["chapters"]["nodes"]:
            try:
                self.engine.graphql(
                    """mutation ($input: FetchMangaAndChaptersInput!) {
                        fetchMangaAndChapters(input: $input) { manga { id } }
                    }""",
                    {"input": {"id": manga, "fetchManga": True, "fetchChapters": True}}, timeout=75,
                )
                data = self.engine.graphql(query, {"id": manga}, timeout=20)["manga"]
            except GraphQLError as error:
                if not data["chapters"]["nodes"] or refresh:
                    raise
                fetch_error = motor_error(error, "client/manga")[2]
        self.cover_for(data)
        meta = {row["key"]: row["value"] for row in data.pop("meta") if row["key"] in META_KEYS}
        chapters = [self.chapter_row(row) for row in data.pop("chapters")["nodes"]]
        chapters.sort(key=lambda row: row["sourceOrder"], reverse=True)
        return {
            "id": data["id"], "title": data["title"], "author": data.get("author") or "",
            "artist": data.get("artist") or "", "description": data.get("description") or "",
            "genre": data.get("genre") or [], "status": data["status"], "cover": data.get("cover"),
            "inLibrary": data["inLibrary"], "sourceId": str(data["sourceId"]),
            "source": (data.get("source") or {}).get("displayName") or "",
            "categories": [node["id"] for node in data["categories"]["nodes"]],
            "meta": meta, "chapters": chapters, "warning": fetch_error,
            "customCover": self.custom_cover_path(data["id"]).exists(),
        }

    def set_manga_meta(self, manga, key, value):
        if key not in META_KEYS:
            raise ValueError("Preferencia desconocida.")
        if not isinstance(value, str) or len(value) > 4096:
            raise ValueError("La preferencia excede el tamaño admitido.")
        self.engine.graphql(
            """mutation ($input: SetMangaMetaInput!) { setMangaMeta(input: $input) { meta { key } } }""",
            {"input": {"meta": {"mangaId": manga, "key": key, "value": value}}},
        )
        return {"saved": True}

    # ----- chapters and progress -----------------------------------------
    def update_chapters(self, ids, patch):
        allowed = {}
        for key, field in (("read", "isRead"), ("bookmarked", "isBookmarked")):
            if key in patch:
                allowed[field] = strict_bool(patch[key], key)
        if "lastPageRead" in patch:
            allowed["lastPageRead"] = bounded_id(patch["lastPageRead"], 100000, minimum=0)
        if not allowed:
            raise ValueError("No hay cambios para aplicar.")
        self.engine.graphql(
            """mutation ($input: UpdateChaptersInput!) { updateChapters(input: $input) { chapters { id } } }""",
            {"input": {"ids": ids, "patch": allowed}}, timeout=30,
        )
        return {"updated": len(ids)}

    def progress(self, chapter, page, finished):
        patch = {"lastPageRead": page}
        if finished:
            patch["isRead"] = True
        self.engine.graphql(
            """mutation ($input: UpdateChapterInput!) { updateChapter(input: $input) { chapter { id } } }""",
            {"input": {"id": chapter, "patch": patch}},
        )
        return {"saved": True}

    def chapter_pages(self, chapter):
        result = self.engine.graphql(
            """mutation ($input: FetchChapterPagesInput!) {
                fetchChapterPages(input: $input) { pages chapter { """ + CHAPTER_FIELDS + """ mangaId } }
            }""",
            {"input": {"chapterId": chapter}}, timeout=75,
        )["fetchChapterPages"]
        paths = result["pages"]
        if len(paths) > 2048:
            raise RuntimeError("El capítulo excede el límite del lector.")
        page_urls = []
        with self.lock:
            for path in paths:
                target = urlsplit(path)
                if (target.scheme or target.netloc or target.fragment
                        or not re.fullmatch(r"/api/v1/manga/\d+/chapter/\d+/page/\d+", target.path)):
                    raise RuntimeError("El motor devolvió una dirección de página inesperada.")
                key = secrets.token_urlsafe(12)
                self.pages[key] = path
                page_urls.append(f"{self.prefix}client/image?key={key}")
            while len(self.pages) > 8192:
                self.pages.popitem(last=False)
        info = self.chapter_row(result["chapter"])
        info["mangaId"] = result["chapter"]["mangaId"]
        return {"pages": page_urls, "chapter": info}

    # ----- updates and history -------------------------------------------
    def updates(self, start=0, limit=100):
        """One block of news, newest first; "next" is where the following block starts."""
        rows = []
        chapters = self.pages_of(
            "chapters", "filter: {inLibrary: {equalTo: true}}, "
            "order: [{by: FETCHED_AT, byType: DESC}, {by: SOURCE_ORDER, byType: DESC}]",
            CHAPTER_FIELDS + " manga { id title thumbnailUrl inLibraryAt }", start=start)
        for offset, chapter in chapters:
            manga = self.cover_for(dict(chapter.pop("manga")))
            # Like Mihon, chapters fetched while adding a title are not news.
            if as_int(chapter.get("fetchedAt")) <= as_int(manga.get("inLibraryAt")) + 2:
                continue
            row = self.chapter_row(chapter)
            row["manga"] = {"id": manga["id"], "title": manga["title"], "cover": manga.get("cover")}
            rows.append(row)
            if len(rows) >= limit:
                chapters.close()
                return {"rows": rows, "next": offset + 1}
        return {"rows": rows, "next": None}

    def history(self, limit=60):
        """The latest read chapter of the `limit` most recently read titles.

        A light scan finds them (a title's first hit is its latest read), then one query
        loads their details, so long reading streaks of one title no longer push others out."""
        chosen = {}
        scan = self.pages_of("chapters", 'filter: {lastReadAt: {greaterThan: "0"}}, '
                             "order: [{by: LAST_READ_AT, byType: DESC}, {by: ID, byType: DESC}]",
                             "id manga { id }", size=1000)
        more = False
        for _offset, chapter in scan:
            manga = chapter["manga"]["id"]
            if manga in chosen:
                continue
            if len(chosen) >= limit:
                more = True
                scan.close()
                break
            chosen[manga] = chapter["id"]
        order = {chapter: index for index, chapter in enumerate(chosen.values())}
        rows = []
        ids = list(order)
        for begin in range(0, len(ids), 500):
            data = self.engine.graphql(
                """query ($ids: [Int!]) { chapters(filter: {id: {in: $ids}}) {
                    nodes { """ + CHAPTER_FIELDS + """ manga { id title thumbnailUrl } } } }""",
                {"ids": ids[begin:begin + 500]}, timeout=30)["chapters"]["nodes"]
            for chapter in data:
                manga = self.cover_for(dict(chapter.pop("manga")))
                row = self.chapter_row(chapter)
                row["manga"] = {"id": manga["id"], "title": manga["title"], "cover": manga.get("cover")}
                rows.append(row)
        rows.sort(key=lambda row: order.get(row["id"], len(order)))
        return {"rows": rows, "more": more}

    def update_library(self, category=None):
        """Every title, or only one category's (as Mihon does from a category tab)."""
        payload = {} if category is None else {"categories": [bounded_id(category, minimum=0)]}
        self.engine.graphql(
            """mutation ($input: UpdateLibraryInput!) { updateLibrary(input: $input) { updateStatus { jobsInfo { isRunning } } } }""",
            {"input": payload}, timeout=30,
        )
        return self.update_status()

    def update_status(self):
        info = self.engine.graphql(
            "{ libraryUpdateStatus { jobsInfo { isRunning totalJobs finishedJobs } } }"
        )["libraryUpdateStatus"]["jobsInfo"]
        return {"running": info["isRunning"], "total": info["totalJobs"], "finished": info["finishedJobs"]}

    # ----- extensions -----------------------------------------------------
    def extension_catalog(self):
        catalog = self.engine.graphql("{ extensionStores { nodes { indexUrl } } }")
        if not any(store["indexUrl"] == KEIYOUSHI for store in catalog["extensionStores"]["nodes"]):
            self.engine.graphql(
                """mutation ($input: AddExtensionStoreInput!) {
                    addExtensionStore(input: $input) { extensionStore { indexUrl } }
                }""",
                {"input": {"indexUrl": KEIYOUSHI}}, timeout=30,
            )
        return self.with_extension_icons(self.engine.graphql(
            """mutation {
                fetchExtensions(input: {}) { extensions { pkgName name lang isInstalled hasUpdate isObsolete versionName iconUrl } }
            }""", timeout=45,
        )["fetchExtensions"]["extensions"])

    def installed_extensions(self):
        return self.with_extension_icons(self.engine.graphql(
            """{ extensions(condition: {isInstalled: true}) {
                nodes { pkgName name lang isInstalled hasUpdate isObsolete versionName iconUrl } } }"""
        )["extensions"]["nodes"])

    def with_extension_icons(self, rows):
        # Same proxy as source icons: only engine-local icon paths are accepted.
        with self.lock:
            for row in rows:
                icon = row.pop("iconUrl", None) or ""
                package = row.get("pkgName") or ""
                if (re.fullmatch(r"[A-Za-z0-9_.]{3,180}", package)
                        and re.fullmatch(r"/api/v1/extension/icon/[A-Za-z0-9_.\-]{1,200}", icon)):
                    self.icons["ext:" + package] = icon
                    row["icon"] = f"{self.prefix}client/icon?extension={package}"
        return rows

    def extension_action(self, package, action):
        if not isinstance(package, str) or not re.fullmatch(r"[A-Za-z0-9_.]{3,180}", package):
            raise ValueError("Selecciona una extensión del catálogo.")
        if action not in ("install", "uninstall", "update"):
            raise ValueError("Acción de extensión desconocida.")
        result = self.engine.graphql(
            """query ($package: String!) {
                extension(pkgName: $package) { pkgName storeIndexUrl isInstalled hasUpdate }
            }""", {"package": package},
        )["extension"]
        if not result:
            raise ValueError("La extensión no figura en el catálogo.")
        # Code from an extension is only installed or updated from the authorized store.
        if action in ("install", "update") and result["storeIndexUrl"] != KEIYOUSHI:
            raise ValueError("La extensión seleccionada no figura en el catálogo de Keiyoushi.")
        if action == "install":
            if result["isInstalled"]:
                return {"installed": True}
        elif not result["isInstalled"]:
            return {"installed": False}
        response = self.engine.graphql(
            """mutation ($input: UpdateExtensionInput!) {
                updateExtension(input: $input) { extension { isInstalled hasUpdate } }
            }""", {"input": {"id": package, "patch": {action: True}}}, timeout=60,
        )["updateExtension"]
        extension = (response or {}).get("extension") or {}
        if action != "uninstall" and not extension.get("isInstalled"):
            raise RuntimeError("Suwayomi no confirmó la instalación.")
        if action == "uninstall" and extension.get("isInstalled"):
            raise RuntimeError("Suwayomi no confirmó la desinstalación.")
        if action == "update" and extension.get("hasUpdate"):
            raise RuntimeError("Suwayomi no confirmó la actualización.")
        return {"installed": bool(extension.get("isInstalled"))}

    # ----- downloads ------------------------------------------------------
    def downloaded(self):
        rows = []
        for _offset, chapter in self.pages_of("chapters", "condition: {isDownloaded: true}, order: [{by: ID, byType: DESC}]",
                                              CHAPTER_FIELDS + " manga { id title thumbnailUrl }"):
            manga = self.cover_for(dict(chapter.pop("manga")))
            row = self.chapter_row(chapter)
            row["manga"] = {"id": manga["id"], "title": manga["title"], "cover": manga.get("cover")}
            rows.append(row)
        return rows

    def queue(self):
        data = self.engine.graphql("""{ downloadStatus { state queue {
            position progress state tries chapter { id name } manga { id title thumbnailUrl } } } }""")
        rows = []
        for item in data["downloadStatus"]["queue"]:
            manga = self.cover_for(dict(item["manga"]))
            rows.append({
                "chapter": item["chapter"], "progress": item["progress"], "state": item["state"],
                "tries": item["tries"], "position": item["position"],
                "manga": {"id": manga["id"], "title": manga["title"], "cover": manga.get("cover")},
            })
        rows.sort(key=lambda row: row["position"])
        return {"running": data["downloadStatus"]["state"] == "STARTED", "queue": rows}

    def queue_action(self, action, ids=None):
        mutations = {
            "start": "startDownloader(input: {}) { downloadStatus { state } }",
            "stop": "stopDownloader(input: {}) { downloadStatus { state } }",
            "clear": "clearDownloader(input: {}) { downloadStatus { state } }",
        }
        if action in mutations:
            self.engine.graphql("mutation { " + mutations[action] + " }", timeout=20)
        elif action == "remove":
            self.engine.graphql(
                """mutation ($input: DequeueChapterDownloadsInput!) {
                    dequeueChapterDownloads(input: $input) { downloadStatus { state } }
                }""", {"input": {"ids": id_list(ids)}}, timeout=20,
            )
        else:
            raise ValueError("Acción de descargas desconocida.")
        return self.queue()

    def queue_move(self, chapter, to):
        self.engine.graphql(
            """mutation ($input: ReorderChapterDownloadInput!) {
                reorderChapterDownload(input: $input) { downloadStatus { state } }
            }""", {"input": {"chapterId": bounded_id(chapter), "to": bounded_id(to, minimum=0)}}, timeout=20,
        )
        return self.queue()

    def enqueue(self, ids):
        self.engine.graphql(
            """mutation ($input: EnqueueChapterDownloadsInput!) {
                enqueueChapterDownloads(input: $input) { downloadStatus { state } }
            }""", {"input": {"ids": ids}}, timeout=35,
        )
        return self.queue()

    def delete_downloads(self, ids):
        self.engine.graphql(
            """mutation ($input: DeleteDownloadedChaptersInput!) {
                deleteDownloadedChapters(input: $input) { chapters { id } }
            }""", {"input": {"ids": ids}}, timeout=35,
        )
        return {"deleted": len(ids)}

    # ----- settings -------------------------------------------------------
    def settings(self):
        rows = self.engine.graphql(
            """query ($key: String!) { metas(condition: {key: $key}) { nodes { key value } } }""",
            {"key": SETTINGS_KEY},
        )["metas"]["nodes"]
        if not rows:
            return {}
        try:
            value = json.loads(rows[0]["value"])
        except json.JSONDecodeError:
            return {}
        return value if isinstance(value, dict) else {}

    # Engine settings the client may change, with their accepted values. Anything else in
    # Suwayomi's settings (paths, ports, auth, proxies) stays out of reach of the UI.
    ENGINE_SETTINGS = {
        "excludeCompleted": bool,
        "excludeNotStarted": bool,
        "excludeEntryWithUnreadChapters": bool,
        "autoDownloadNewChapters": bool,
        "autoDownloadNewChaptersLimit": (0, 50),
        "globalUpdateInterval": (0, 6, 12, 24, 48, 168),
        "backupInterval": (0, 1, 2, 3, 7),
        "backupTTL": (1, 90),
    }

    def engine_settings(self):
        fields = " ".join(self.ENGINE_SETTINGS)
        return self.engine.graphql("{ settings { " + fields + " } }")["settings"]

    def save_engine_settings(self, value):
        if not isinstance(value, dict) or not value:
            raise ValueError("No hay ajustes para guardar.")
        patch = {}
        for key, item in value.items():
            rule = self.ENGINE_SETTINGS.get(key)
            if rule is None:
                raise ValueError("Ajuste del motor no admitido.")
            if rule is bool:
                if not isinstance(item, bool):
                    raise ValueError("El ajuste debe ser verdadero o falso.")
            elif key in ("autoDownloadNewChaptersLimit", "backupTTL"):
                if isinstance(item, bool) or not isinstance(item, int) or not rule[0] <= item <= rule[1]:
                    raise ValueError(f"El valor debe estar entre {rule[0]} y {rule[1]}.")
            elif isinstance(item, bool) or item not in rule:
                raise ValueError("Intervalo de actualización no admitido.")
            patch[key] = float(item) if key == "globalUpdateInterval" else item
        fields = " ".join(self.ENGINE_SETTINGS)
        return self.engine.graphql(
            "mutation ($input: SetSettingsInput!) { setSettings(input: $input) { settings { " + fields + " } } }",
            {"input": {"settings": patch}},
        )["setSettings"]["settings"]

    def save_settings(self, value):
        if not isinstance(value, dict):
            raise ValueError("Los ajustes deben ser un objeto.")
        text = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        if len(text) > 16384:
            raise ValueError("Los ajustes exceden el tamaño admitido.")
        self.engine.graphql(
            """mutation ($input: SetGlobalMetaInput!) { setGlobalMeta(input: $input) { meta { key } } }""",
            {"input": {"meta": {"key": SETTINGS_KEY, "value": text}}},
        )
        return {"saved": True}

    # ----- images ---------------------------------------------------------
    def image(self, key):
        with self.lock:
            path = self.pages.get(key)
        if path is None:
            raise ValueError("Esta página ya no está disponible. Abre el capítulo de nuevo.")
        return self.fetch_image(path, MAX_IMAGE)

    def cover(self, manga_id):
        custom = self.custom_cover_path(manga_id)
        if custom.exists():
            return self.custom_cover(custom)
        return self.fetch_image(f"/api/v1/manga/{manga_id}/thumbnail", 8 * 1024 * 1024)

    def icon(self, source_id):
        with self.lock:
            path = self.icons.get(source_id)
        if path is None:
            raise ValueError("Ícono no disponible.")
        return self.fetch_image(path, 1024 * 1024)

    @contextmanager
    def fetch_image(self, path, limit):
        connection = http.client.HTTPConnection(HOST, self.engine.port, timeout=20)
        try:
            connection.request("GET", path)
            response = connection.getresponse()
            if response.status != 200:
                raise RuntimeError("El motor no devolvió una imagen compatible.")
            length = response.length
            if length is not None and not 1 <= length <= limit:
                raise RuntimeError("La imagen excede el tamaño admitido o está vacía.")
            head = response.read(16)
            kind = image_kind(head)
            if kind is None:
                raise RuntimeError("El motor no devolvió una imagen compatible.")
            if length is not None:
                yield _Prefixed(head, response), kind, length
                return
            # Preserve size validation before replying when the engine sends a chunked body.
            with SpooledTemporaryFile(max_size=512 * 1024, dir=self.temp_dir) as content:
                content.write(head)
                while block := response.read(IMAGE_BLOCK):
                    content.write(block)
                    if content.tell() > limit:
                        raise RuntimeError("La imagen excede el tamaño admitido.")
                length = content.tell()
                if not length:
                    raise RuntimeError("El motor devolvió una imagen vacía.")
                content.seek(0)
                yield content, kind, length
        finally:
            connection.close()


class ReaderHandler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def headers_for(self, status, length, kind, cache):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", cache)
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy",
                         "default-src 'none'; script-src 'self'; style-src 'self'; "
                         "img-src 'self' data:; connect-src 'self'; base-uri 'none'; "
                         "form-action 'none'; frame-ancestors 'none'")
        self.end_headers()

    def reply(self, status, body, kind, *, cache="no-store"):
        try:
            self.headers_for(status, len(body), kind, cache)
            self.wfile.write(body)
        except OSError:
            return

    def reply_image(self, source, cache="no-store"):
        with source as (image, kind, length):
            try:
                self.headers_for(200, length, kind, cache)
                shutil.copyfileobj(image, self.wfile, IMAGE_BLOCK)
            except (OSError, http.client.IncompleteRead):
                # Once headers are sent, an interrupted image is retried by the reader.
                self.close_connection = True

    def reply_json(self, status, data):
        self.reply(status, json.dumps(data, ensure_ascii=False).encode("utf-8"),
                   "application/json; charset=utf-8")

    def reply_motor_error(self, error, route):
        status, code, message = motor_error(error, route)
        print(f"Solicitud al motor ({code}): {str(error).partition(chr(10))[0][:500]}",
              file=sys.stderr, flush=True)
        self.reply_json(status, {"code": code, "error": message})

    def motor_ready(self):
        if self.server.engine.process.poll() is not None:
            self.reply_json(503, {"code": "engine_unavailable",
                                 "error": "Suwayomi se detuvo. Vuelve a abrir Yomu-Mihon."})
            return False
        return True

    def json_body(self):
        if self.headers.get_content_type() != "application/json":
            raise ValueError("Formato de envío incompatible.")
        size = int(self.headers.get("Content-Length", "0"))
        if not 0 < size <= MAX_JSON_BODY:
            raise ValueError("La solicitud está vacía o es demasiado grande.")
        try:
            body = json.loads(self.rfile.read(size).decode("utf-8"))
        except (UnicodeError, json.JSONDecodeError) as error:
            raise ValueError("La solicitud no es JSON válido.") from error
        if not isinstance(body, dict):
            raise ValueError("La solicitud debe ser un objeto.")
        return body

    def do_POST(self):
        self.connection.settimeout(30)
        expected_host = f"{HOST}:{self.server.server_port}"
        route = ""
        try:
            target = urlsplit(self.path)
            if (self.headers.get("Host") != expected_host
                    or self.headers.get("Origin") != f"http://{expected_host}"
                    or target.netloc or not target.path.startswith(self.server.prefix)):
                self.reply_json(404, {"error": "Recurso no disponible."})
                return
            route = target.path.removeprefix(self.server.prefix)
            params = parse_qs(target.query, max_num_fields=2)
            if route in ("client/backup-check", "client/backup-restore"):
                if self.headers.get_content_type() != "application/octet-stream":
                    raise ValueError("Formato de envío incompatible.")
                size = int(self.headers.get("Content-Length", "0"))
                if not 20 <= size <= MAX_BACKUP:
                    raise ValueError("El respaldo debe pesar entre 20 bytes y 256 MB.")
                data = self.rfile.read(size)
                backups = self.server.backups
                self.reply_json(200, backups.check(data) if route == "client/backup-check" else backups.restore(data))
                return
            if route == "client/custom-cover":
                if self.headers.get_content_type() != "application/octet-stream":
                    raise ValueError("Formato de envío incompatible.")
                result = self.server.api.set_custom_cover(bounded_id(params.get("manga", [""])[0], minimum=1),
                                                          self.rfile, int(self.headers.get("Content-Length", "0")))
                self.reply_json(200, result)
                return
            if route == "client/import-series":
                if self.headers.get_content_type() != "application/octet-stream":
                    raise ValueError("Formato de envío incompatible.")
                size = int(self.headers.get("Content-Length", "0"))
                if not self.server.import_lock.acquire(blocking=False):
                    self.reply_json(409, {"error": "Espera a que termine la importación actual."})
                    return
                try:
                    result = import_series_chapter(self.server.data_dir, params.get("series", [""])[0],
                                                   params.get("name", [""])[0], self.rfile, size, self.server.stopping)
                finally:
                    self.server.import_lock.release()
                self.reply_json(201, result)
                return
            if route == "client/import":
                if self.headers.get_content_type() != "application/octet-stream":
                    raise ValueError("Formato de envío incompatible.")
                size = int(self.headers.get("Content-Length", "0"))
                if not self.server.import_lock.acquire(blocking=False):
                    self.reply_json(409, {"error": "Espera a que termine la importación actual."})
                    return
                try:
                    title = import_chapter(self.server.data_dir, params.get("name", [""])[0], self.rfile,
                                           size, self.server.stopping)
                finally:
                    self.server.import_lock.release()
                self.reply_json(201, {"title": title})
                return
            if not self.motor_ready():
                return
            api = self.server.api
            body = {} if route == "client/extensions" else self.json_body()
            if route == "client/extensions":
                result = api.extension_catalog()
            elif route == "client/extension":
                result = api.extension_action(body.get("package"), body.get("action"))
            elif route == "client/cover-reset":
                result = api.reset_custom_cover(bounded_id(body.get("manga"), minimum=1))
            elif route == "client/export":
                result = self.server.exporter.start(id_list(body.get("chapters")), body.get("folder"))
            elif route == "client/export-cancel":
                result = self.server.exporter.cancel()
            elif route == "client/backup":
                result = self.server.backups.save_to(self.server.exporter.folder(body.get("folder")))
            elif route == "client/backup-check-saved":
                result = self.server.backups.check(self.server.backups.read_named(body.get("name")))
            elif route == "client/backup-restore-saved":
                result = self.server.backups.restore(self.server.backups.read_named(body.get("name")))
            elif route == "client/library":
                result = api.set_in_library(bounded_id(body.get("manga"), minimum=1),
                                            strict_bool(body.get("inLibrary"), "inLibrary"))
            elif route == "client/manga-categories":
                categories = body.get("categories")
                if not isinstance(categories, list) or len(categories) > 500:
                    raise ValueError("Selección de categorías inválida.")
                result = api.set_manga_categories(bounded_id(body.get("manga"), minimum=1),
                                                  [bounded_id(value, minimum=1) for value in categories])
            elif route == "client/manga-meta":
                result = api.set_manga_meta(bounded_id(body.get("manga"), minimum=1),
                                            body.get("key"), body.get("value"))
            elif route == "client/category":
                result = api.category(body)
            elif route == "client/chapters":
                result = api.update_chapters(id_list(body.get("ids")), body)
            elif route == "client/progress":
                result = api.progress(bounded_id(body.get("chapter"), minimum=1),
                                      bounded_id(body.get("page"), 100000, minimum=0),
                                      strict_bool(body.get("finished"), "finished", False))
            elif route == "client/download":
                result = api.enqueue(id_list(body.get("ids")))
            elif route == "client/delete-downloads":
                result = api.delete_downloads(id_list(body.get("ids")))
            elif route == "client/queue":
                if body.get("action") == "move":
                    result = api.queue_move(body.get("chapter"), body.get("to"))
                else:
                    result = api.queue_action(body.get("action"), body.get("ids"))
            elif route == "client/update-library":
                result = api.update_library(body.get("category"))
            elif route == "client/settings":
                result = api.save_settings(body.get("value"))
            elif route == "client/engine-settings":
                result = api.save_engine_settings(body.get("value"))
            else:
                self.reply_json(404, {"error": "Recurso no disponible."})
                return
            self.reply_json(200, result)
        except FileExistsError as error:
            self.reply_json(409, {"error": str(error)})
        except ValueError as error:
            self.reply_json(400, {"error": str(error)})
        except ENGINE_EXCEPTIONS as error:
            if route in ("client/import", "client/import-series") and isinstance(error, OSError):
                if isinstance(error, InterruptedError):
                    self.reply_json(503, {"error": str(error)})
                else:
                    self.reply_json(500, {"error": "No se pudo guardar el capítulo. Comprueba el espacio y los permisos."})
            else:
                self.reply_motor_error(error, route)

    def do_GET(self):
        self.connection.settimeout(20)
        host = f"{HOST}:{self.server.server_port}"
        route = ""
        try:
            target = urlsplit(self.path)
            if (self.headers.get("Host") != host or target.netloc
                    or not target.path.startswith(self.server.prefix)):
                self.reply_json(404, {"error": "Recurso no disponible."})
                return
            route = target.path.removeprefix(self.server.prefix)
            if route in ASSETS:
                name, kind = ASSETS[route]
                self.reply(200, (APP_ROOT / "ui" / name).read_bytes(), kind)
                return
            params = parse_qs(target.query, max_num_fields=5)
            api = self.server.api
            if not self.motor_ready():
                return
            one = lambda name, default="": params.get(name, [default])[0]
            if route == "client/sources":
                result = api.sources()
            elif route == "client/export-status":
                result = self.server.exporter.status()
            elif route == "client/backups":
                result = self.server.backups.listing()
            elif route == "client/verify":
                result = api.verify_url(one("source"), one("manga"), one("chapter"))
            elif route == "client/backup-status":
                result = self.server.backups.status(one("id"))
            elif route in ("client/search", "client/global"):
                source = str(bounded_id(one("source"), LONG_LIMIT))
                query = one("q").strip()
                if not 1 <= len(query) <= 150:
                    raise ValueError("Escribe un título de 1 a 150 caracteres.")
                page = bounded_id(one("page", "1"), minimum=1)
                result = api.titles(source, page, query=query)
            elif route == "client/browse":
                source = str(bounded_id(one("source"), LONG_LIMIT))
                page = bounded_id(one("page", "1"), minimum=1)
                kind = "LATEST" if one("type") == "latest" else "POPULAR"
                result = api.titles(source, page, kind=kind)
            elif route == "client/library":
                result = api.library()
            elif route == "client/manga":
                result = api.manga(bounded_id(one("manga"), minimum=1), one("refresh") == "1")
            elif route == "client/pages":
                result = api.chapter_pages(bounded_id(one("chapter"), minimum=1))
            elif route == "client/updates":
                result = api.updates(bounded_id(one("start", "0"), minimum=0), bounded_id(one("limit", "100"), 500, minimum=1))
            elif route == "client/history":
                result = api.history(bounded_id(one("limit", "60"), 5000, minimum=1))
            elif route == "client/update-status":
                result = api.update_status()
            elif route == "client/downloads":
                result = api.downloaded()
            elif route == "client/queue":
                result = api.queue()
            elif route == "client/installed-extensions":
                result = api.installed_extensions()
            elif route == "client/settings":
                result = api.settings()
            elif route == "client/engine-settings":
                result = api.engine_settings()
            elif route == "client/cover":
                manga = bounded_id(one("manga"), minimum=1)
                self.reply_image(api.cover(manga), cache="private, max-age=3600")
                return
            elif route == "client/icon":
                package = one("extension")
                if package:
                    if not re.fullmatch(r"[A-Za-z0-9_.]{3,180}", package):
                        raise ValueError("Ícono no disponible.")
                    key = "ext:" + package
                else:
                    key = str(bounded_id(one("source"), LONG_LIMIT))
                self.reply_image(api.icon(key), cache="private, max-age=86400")
                return
            elif route == "client/image":
                self.reply_image(api.image(one("key")), cache="private, max-age=600")
                return
            else:
                self.reply_json(404, {"error": "Recurso no disponible."})
                return
            self.reply_json(200, result)
        except ValueError as error:
            self.reply_json(400, {"error": str(error)})
        except ENGINE_EXCEPTIONS as error:
            self.reply_motor_error(error, route)


class DesktopServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, address, handler, engine, stopping):
        super().__init__(address, handler)
        self.engine = engine
        self.stopping = stopping
        self.import_lock = Lock()
        self.requests = set()
        self.changed = Condition()

    def process_request(self, request, address):
        with self.changed:
            if len(self.requests) < MAX_ACTIVE_REQUESTS and not self.stopping.is_set():
                self.requests.add(request)
                super().process_request(request, address)
                return
        try:
            request.settimeout(0.2)
            body = b'{"code":"busy","error":"Hay varias solicitudes en curso. Intenta de nuevo."}'
            request.sendall(
                b"HTTP/1.0 503 Service Unavailable\r\nRetry-After: 1\r\nContent-Type: application/json\r\n"
                + f"Content-Length: {len(body)}\r\n\r\n".encode("ascii") + body
            )
        except OSError:
            pass
        self.shutdown_request(request)

    def process_request_thread(self, request, address):
        try:
            request.settimeout(20)
            super().process_request_thread(request, address)
        finally:
            with self.changed:
                self.requests.discard(request)
                self.changed.notify_all()

    def finish_requests(self):
        with self.changed:
            self.changed.wait_for(lambda: not self.requests, timeout=3)
            for request in self.requests:
                try:
                    request.shutdown(SHUT_RDWR)
                except OSError:
                    continue


def main():
    parser = ArgumentParser()
    parser.add_argument("--bundle", type=Path, required=True)
    parser.add_argument("--data", type=Path, required=True)
    args = parser.parse_args()
    stopping = Event()
    exporter_box = []
    pending_folders = []

    def watch_parent():
        # The window keeps stdin open while it lives. Each line it writes registers a folder the
        # user chose in a native dialog ("folder <token> <path>"); end of input means "stop".
        # Unbuffered reads on purpose: a daemon thread blocked inside Python's buffered stdin
        # crashes the interpreter at exit (seen as 0xC0000005 when startup fails).
        pending = b""
        try:
            while block := os.read(sys.stdin.fileno(), 4096):
                pending += block
                while b"\n" in pending and len(pending) < 65536:
                    raw, pending = pending.split(b"\n", 1)
                    parts = raw.decode("utf-8", "replace").rstrip("\r").split(" ", 2)
                    if len(parts) == 3 and parts[0] == "folder":
                        if exporter_box:
                            exporter_box[0].register_folder(parts[1], parts[2])
                        else:
                            pending_folders.append(parts[1:])
                if len(pending) >= 65536:
                    pending = b""
        finally:
            stopping.set()

    Thread(target=watch_parent, daemon=True).start()
    with Engine(args.bundle, args.data) as engine:
        prepare_demo(engine.data_dir)
        try:
            port = engine.start(stopping)
        except InterruptedError:
            return
        with DesktopServer((HOST, 0), ReaderHandler, engine, stopping) as server:
            server.prefix = f"/{secrets.token_urlsafe(24)}/"
            server.api = ReaderApi(port, server.prefix, engine.data_dir / "tmp")
            server.exporter = Exporter(server.api.engine.graphql, server.api.fetch_image, stopping)
            server.backups = Backups(server.api.engine, engine.data_dir, after_restore=server.api.restore_covers)
            exporter_box.append(server.exporter)
            for token, path in pending_folders:
                server.exporter.register_folder(token, path)
            server.data_dir = engine.data_dir
            worker = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.2})
            worker.start()
            try:
                print(f"http://{HOST}:{server.server_port}{server.prefix}", flush=True)
                stopping.wait()
            finally:
                server.shutdown()
                worker.join()
                server.finish_requests()


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError, http.client.HTTPException) as error:
        print(str(error), file=sys.stderr, flush=True)
        raise SystemExit(1) from None
