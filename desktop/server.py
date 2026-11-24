# SPDX-License-Identifier: MPL-2.0
"""Local desktop UI and a limited bridge to the owned Suwayomi process."""

from argparse import ArgumentParser
from collections import OrderedDict
from contextlib import contextmanager
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import secrets
import shutil
from socket import SHUT_RDWR
import sys
from tempfile import SpooledTemporaryFile
from threading import Condition, Event, Lock, Thread
from urllib.parse import parse_qs, urlsplit

from desktop.engine import Engine
from desktop.import_book import import_chapter
from tools.verify_suwayomi import HOST, GraphQLError, SuwayomiApi


APP_ROOT = Path(__file__).resolve().parent
ASSETS = {
    "": ("index.html", "text/html; charset=utf-8"),
    "app.js": ("app.js", "text/javascript; charset=utf-8"),
    "styles.css": ("styles.css", "text/css; charset=utf-8"),
}
IMAGE_TYPES = {"image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/bmp"}
MAX_IMAGE = 32 * 1024 * 1024
KEIYOUSHI = "https://github.com/keiyoushi/extensions/raw/repo/index.pb"
IMAGE_BLOCK = 64 * 1024
MAX_ACTIVE_REQUESTS = 12
ENGINE_EXCEPTIONS = (RuntimeError, OSError, http.client.HTTPException, KeyError, TypeError)


def motor_error(error, route):
    detail = str(error).partition("\n")[0].casefold()
    if route == "client/search" and isinstance(error, GraphQLError) and "no search" in detail:
        return 501, "search_unsupported", "Esta fuente no admite búsqueda por título. Abre su catálogo."
    if isinstance(error, TimeoutError) or any(text in detail for text in ("timed out", "timeout")):
        return 504, "timeout", "La solicitud superó el tiempo de espera. Intenta de nuevo."
    if isinstance(error, (ConnectionError, http.client.RemoteDisconnected)):
        return 503, "engine_unavailable", "Se perdió la conexión con Suwayomi. Vuelve a abrir Yomu-Mihon."
    if isinstance(error, GraphQLError) and any(text in detail for text in (
        "cloudflare bypass currently disabled", "http error 403", "http error 451", "access denied",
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


class ReaderApi:
    def __init__(self, port, prefix, temp_dir):
        self.engine = SuwayomiApi(port)
        self.prefix = prefix
        self.pages = OrderedDict()
        self.lock = Lock()
        self.temp_dir = temp_dir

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

    @contextmanager
    def fetch_image(self, path, limit):
        connection = http.client.HTTPConnection(HOST, self.engine.port, timeout=15)
        try:
            connection.request("GET", path)
            response = connection.getresponse()
            kind = response.headers.get_content_type()
            if response.status != 200 or kind not in IMAGE_TYPES:
                raise RuntimeError("El motor no devolvió una imagen compatible.")
            length = response.length
            if length is not None:
                if not 1 <= length <= limit:
                    raise RuntimeError("La imagen excede el tamaño admitido o está vacía.")
                yield response, kind, length
                return
            # Preserve size validation before replying when the engine sends a chunked body.
            with SpooledTemporaryFile(max_size=512 * 1024, dir=self.temp_dir) as content:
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


def bounded_id(value, limit):
    if not re.fullmatch(r"-?[0-9]{1,19}", value) or not -limit - 1 <= int(value) <= limit:
        raise ValueError("Identificador inválido.")
    return int(value)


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
                         "img-src 'self'; connect-src 'self'; base-uri 'none'; "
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
            elif not self.motor_ready():
                return
            elif route == "client/extensions":
                self.reply_json(200, self.server.api.extension_catalog())
            elif route == "client/install":
                self.reply_json(200, self.server.api.install_extension(params.get("package", [""])[0]))
            elif route == "client/download":
                chapter = bounded_id(params.get("chapter", [""])[0], 2**31 - 1)
                self.reply_json(200, self.server.api.enqueue_download(chapter))
            else:
                self.reply_json(404, {"error": "Recurso no disponible."})
        except FileExistsError as error:
            self.reply_json(409, {"error": str(error)})
        except ValueError as error:
            self.reply_json(400, {"error": str(error)})
        except ENGINE_EXCEPTIONS as error:
            if route == "client/import" and isinstance(error, OSError):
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
                self.reply_image(api.cover(manga), cache="private, max-age=600")
                return
            elif route == "client/image":
                self.reply_image(api.image(params.get("key", [""])[0]))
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

    def watch_parent():
        try:
            os.read(sys.stdin.fileno(), 1)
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
