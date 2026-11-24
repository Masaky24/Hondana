# SPDX-License-Identifier: MPL-2.0
"""Local desktop UI and a limited bridge to the owned Suwayomi process."""

from argparse import ArgumentParser
from collections import OrderedDict
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import secrets
import shutil
import sys
from threading import Lock, Thread
from urllib.parse import parse_qs, urlsplit

from desktop.engine import Engine
from desktop.import_book import import_chapter
from tools.verify_suwayomi import HOST, SuwayomiApi


APP_ROOT = Path(__file__).resolve().parent
ASSETS = {
    "": ("index.html", "text/html; charset=utf-8"),
    "app.js": ("app.js", "text/javascript; charset=utf-8"),
    "styles.css": ("styles.css", "text/css; charset=utf-8"),
}
IMAGE_TYPES = {"image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp"}
MAX_IMAGE = 32 * 1024 * 1024
KEIYOUSHI = "https://github.com/keiyoushi/extensions/raw/repo/index.pb"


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


class ReaderApi:
    def __init__(self, port, prefix):
        self.engine = SuwayomiApi(port)
        self.prefix = prefix
        self.pages = OrderedDict()
        self.lock = Lock()

    def sources(self):
        rows = self.engine.graphql("{ sources { nodes { id displayName } } }")["sources"]["nodes"]
        return [
            {"id": str(row["id"]), "name": "Archivos locales" if str(row["id"]) == "0" else row["displayName"]}
            for row in rows
        ]

    def titles(self, source, page=1, query=None):
        result = self.engine.graphql(
            """mutation ($input: FetchSourceMangaInput!) {
                fetchSourceManga(input: $input) { mangas { id title thumbnailUrl } hasNextPage }
            }""",
            {"input": {"source": source, "type": "POPULAR" if query is None else "SEARCH",
                       "page": page, "query": query}},
        )["fetchSourceManga"]
        for manga in result["mangas"]:
            thumbnail = manga.pop("thumbnailUrl", None)
            manga_id = manga["id"]
            if thumbnail == f"/api/v1/manga/{manga_id}/thumbnail":
                manga["cover"] = f"{self.prefix}client/cover?manga={manga_id}"
        return result

    def chapters(self, manga):
        return self.engine.graphql(
            """mutation ($input: FetchMangaAndChaptersInput!) {
                fetchMangaAndChapters(input: $input) { chapters { id name isDownloaded } }
            }""",
            {"input": {"id": manga, "fetchManga": True, "fetchChapters": True}},
        )["fetchMangaAndChapters"]["chapters"]

    def chapter_pages(self, chapter):
        paths = self.engine.graphql(
            """mutation ($input: FetchChapterPagesInput!) {
                fetchChapterPages(input: $input) { pages }
            }""",
            {"input": {"chapterId": chapter}}, timeout=75,
        )["fetchChapterPages"]["pages"]
        if len(paths) > 2048:
            raise RuntimeError("El capítulo excede el límite del lector provisional.")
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
        return {"pages": page_urls}

    def extension_catalog(self):
        catalog = self.engine.graphql("{ extensionStores { nodes { indexUrl } } }")
        if not any(store["indexUrl"] == KEIYOUSHI for store in catalog["extensionStores"]["nodes"]):
            self.engine.graphql(
                """mutation ($input: AddExtensionStoreInput!) {
                    addExtensionStore(input: $input) { extensionStore { indexUrl } }
                }""",
                {"input": {"indexUrl": KEIYOUSHI}}, timeout=30,
            )
        return self.engine.graphql(
            """mutation {
                fetchExtensions(input: {}) { extensions { pkgName name lang isInstalled } }
            }""", timeout=45,
        )["fetchExtensions"]["extensions"]

    def install_extension(self, package):
        if not re.fullmatch(r"[A-Za-z0-9_.]{3,180}", package):
            raise ValueError("Selecciona una extensión del catálogo.")
        result = self.engine.graphql(
            """query ($package: String!) {
                extension(pkgName: $package) { pkgName storeIndexUrl isInstalled }
            }""", {"package": package},
        )["extension"]
        if not result or result["storeIndexUrl"] != KEIYOUSHI:
            raise ValueError("La extensión seleccionada no figura en el catálogo de Keiyoushi.")
        if result["isInstalled"]:
            return {"installed": True}
        result = self.engine.graphql(
            """mutation ($input: UpdateExtensionInput!) {
                updateExtension(input: $input) { extension { isInstalled } }
            }""", {"input": {"id": package, "patch": {"install": True}}}, timeout=50,
        )["updateExtension"]
        if not result or not result["extension"] or not result["extension"]["isInstalled"]:
            raise RuntimeError("Suwayomi no confirmó la instalación.")
        return {"installed": True}

    def downloaded(self):
        data = self.engine.graphql("""{
            chapters(condition: {isDownloaded: true}) { nodes { id name isDownloaded manga { title } } }
        }""")
        return data["chapters"]["nodes"]

    def download_status(self, chapter):
        data = self.engine.graphql(
            """query ($chapter: Int!) {
                chapter(id: $chapter) { isDownloaded manga { sourceId } }
                downloadStatus { queue { state progress chapter { id } } }
            }""", {"chapter": chapter},
        )
        if data["chapter"]["isDownloaded"]:
            return {"state": "FINISHED", "progress": 1}
        if str(data["chapter"]["manga"]["sourceId"]) == "0":
            return {"state": "LOCAL", "progress": 1}
        item = next((row for row in data["downloadStatus"]["queue"] if row["chapter"]["id"] == chapter), None)
        return {"state": item["state"], "progress": item["progress"]} if item else {"state": "NONE", "progress": 0}

    def enqueue_download(self, chapter):
        status = self.download_status(chapter)
        if status["state"] == "ERROR":
            self.engine.graphql(
                """mutation ($input: DequeueChapterDownloadInput!) {
                    dequeueChapterDownload(input: $input) { downloadStatus { state } }
                }""", {"input": {"id": chapter}},
            )
        elif status["state"] != "NONE":
            return status
        self.engine.graphql(
            """mutation ($input: EnqueueChapterDownloadInput!) {
                enqueueChapterDownload(input: $input) { downloadStatus { state } }
            }""", {"input": {"id": chapter}}, timeout=35,
        )
        current = self.download_status(chapter)
        return current if current["state"] != "NONE" else {"state": "QUEUED", "progress": 0}

    def image(self, key):
        with self.lock:
            path = self.pages.get(key)
        if path is None:
            raise ValueError("Esta página ya no está disponible. Abre el capítulo de nuevo.")
        return self.fetch_image(path, MAX_IMAGE)

    def cover(self, manga_id):
        return self.fetch_image(f"/api/v1/manga/{manga_id}/thumbnail", 8 * 1024 * 1024)

    def fetch_image(self, path, limit):
        connection = http.client.HTTPConnection(HOST, self.engine.port, timeout=15)
        try:
            connection.request("GET", path)
            response = connection.getresponse()
            kind = response.headers.get_content_type()
            if response.status != 200 or kind not in IMAGE_TYPES:
                raise RuntimeError("El motor no devolvió una imagen compatible.")
            image = response.read(limit + 1)
            if len(image) > limit:
                raise RuntimeError("La imagen excede el tamaño admitido.")
            return image, kind
        finally:
            connection.close()


def bounded_id(value, limit):
    if not re.fullmatch(r"-?[0-9]{1,19}", value) or not -limit - 1 <= int(value) <= limit:
        raise ValueError("Identificador inválido.")
    return int(value)


class ReaderHandler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def reply(self, status, body, kind, *, cache="no-store"):
        try:
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", cache)
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy",
                             "default-src 'none'; script-src 'self'; style-src 'self'; "
                             "img-src 'self'; connect-src 'self'; base-uri 'none'; "
                             "form-action 'none'; frame-ancestors 'none'")
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            return

    def reply_json(self, status, data):
        self.reply(status, json.dumps(data, ensure_ascii=False).encode("utf-8"),
                   "application/json; charset=utf-8")

    def do_POST(self):
        self.connection.settimeout(30)
        expected_host = f"{HOST}:{self.server.server_port}"
        try:
            target = urlsplit(self.path)
            if (self.headers.get("Host") != expected_host
                    or self.headers.get("Origin") != f"http://{expected_host}"
                    or target.netloc or not target.path.startswith(self.server.prefix)):
                self.reply_json(404, {"error": "Recurso no disponible."})
                return
            route = target.path.removeprefix(self.server.prefix)
            params = parse_qs(target.query, max_num_fields=2)
            if route == "client/import":
                if self.headers.get_content_type() != "application/octet-stream":
                    raise ValueError("Formato de envío incompatible.")
                size = int(self.headers.get("Content-Length", "0"))
                title = import_chapter(self.server.data_dir, params.get("name", [""])[0], self.rfile, size)
                self.reply_json(201, {"title": title})
            elif route == "client/extensions":
                self.reply_json(200, self.server.api.extension_catalog())
            elif route == "client/install":
                self.reply_json(200, self.server.api.install_extension(params.get("package", [""])[0]))
            elif route == "client/download":
                chapter = bounded_id(params.get("chapter", [""])[0], 2**31 - 1)
                self.reply_json(200, self.server.api.enqueue_download(chapter))
            else:
                self.reply_json(404, {"error": "Recurso no disponible."})
        except (BrokenPipeError, ConnectionResetError):
            return
        except FileExistsError as error:
            self.reply_json(409, {"error": str(error)})
        except ValueError as error:
            self.reply_json(400, {"error": str(error)})
        except (RuntimeError, http.client.HTTPException, KeyError) as error:
            print(f"Solicitud al motor: {error}", file=sys.stderr, flush=True)
            self.reply_json(502, {"error": "Suwayomi no pudo completar la solicitud. Intenta de nuevo."})
        except OSError as error:
            print(f"Importación local: {error}", file=sys.stderr, flush=True)
            self.reply_json(500, {"error": "No se pudo guardar el capítulo. Comprueba el espacio y los permisos."})

    def do_GET(self):
        self.connection.settimeout(20)
        host = f"{HOST}:{self.server.server_port}"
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
            if route == "client/sources":
                result = api.sources()
            elif route == "client/search":
                source = str(bounded_id(params.get("source", [""])[0], 2**63 - 1))
                query = params.get("q", [""])[0].strip()
                if not 1 <= len(query) <= 150:
                    raise ValueError("Escribe un título de 1 a 150 caracteres.")
                result = api.titles(source, query=query)["mangas"]
            elif route == "client/browse":
                source = str(bounded_id(params.get("source", [""])[0], 2**63 - 1))
                page = bounded_id(params.get("page", ["1"])[0], 2**31 - 1)
                if page < 1:
                    raise ValueError("La página del catálogo debe ser un número positivo.")
                result = api.titles(source, page)
            elif route == "client/chapters":
                result = api.chapters(bounded_id(params.get("manga", [""])[0], 2**31 - 1))
            elif route == "client/pages":
                result = api.chapter_pages(bounded_id(params.get("chapter", [""])[0], 2**31 - 1))
            elif route == "client/downloads":
                result = api.downloaded()
            elif route == "client/download":
                result = api.download_status(bounded_id(params.get("chapter", [""])[0], 2**31 - 1))
            elif route == "client/cover":
                manga = bounded_id(params.get("manga", [""])[0], 2**31 - 1)
                if manga < 1:
                    raise ValueError("Identificador de manga inválido.")
                image, kind = api.cover(manga)
                self.reply(200, image, kind, cache="private, max-age=600")
                return
            elif route == "client/image":
                image, kind = api.image(params.get("key", [""])[0])
                self.reply(200, image, kind)
                return
            else:
                self.reply_json(404, {"error": "Recurso no disponible."})
                return
            self.reply_json(200, result)
        except (BrokenPipeError, ConnectionResetError):
            return
        except ValueError as error:
            self.reply_json(400, {"error": str(error)})
        except (RuntimeError, OSError, http.client.HTTPException, KeyError, TypeError) as error:
            print(f"Solicitud al motor: {error}", file=sys.stderr, flush=True)
            detail = str(error).partition("\n")[0].lower()
            if any(marker in detail for marker in ("cef", "webview", "chromium")):
                message = "El visor web de Suwayomi no está listo. La primera descarga puede tardar. Intenta abrir el capítulo de nuevo."
            elif isinstance(error, TimeoutError):
                message = "Suwayomi tardó demasiado en responder. Intenta de nuevo."
            else:
                message = "Suwayomi no pudo completar la solicitud. Intenta de nuevo."
            self.reply_json(502, {"error": message})


class DesktopServer(ThreadingHTTPServer):
    daemon_threads = False


def main():
    parser = ArgumentParser()
    parser.add_argument("--bundle", type=Path, required=True)
    parser.add_argument("--data", type=Path, required=True)
    args = parser.parse_args()
    with Engine(args.bundle, args.data) as engine:
        prepare_demo(engine.data_dir)
        port = engine.start()
        with DesktopServer((HOST, 0), ReaderHandler) as server:
            server.prefix = f"/{secrets.token_urlsafe(24)}/"
            server.api = ReaderApi(port, server.prefix)
            server.data_dir = engine.data_dir
            worker = Thread(target=server.serve_forever, kwargs={"poll_interval": 0.2})
            worker.start()
            try:
                print(f"http://{HOST}:{server.server_port}{server.prefix}", flush=True)
                sys.stdin.buffer.read(1)
            finally:
                server.shutdown()
                worker.join()


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, ValueError, http.client.HTTPException) as error:
        print(str(error), file=sys.stderr, flush=True)
        raise SystemExit(1) from None
