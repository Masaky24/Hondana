# SPDX-License-Identifier: MPL-2.0
import io
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import tempfile
from threading import Event, Thread
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from PIL import Image

from desktop.import_book import import_chapter
from desktop.server import motor_error
from tools.verify_suwayomi import GraphQLError, SuwayomiApi


def image_bytes(kind="PNG"):
    content = io.BytesIO()
    with Image.new("RGB", (13, 17), "blue") as image:
        image.save(content, format=kind)
    return content.getvalue()


def archive_bytes(entries):
    stream = io.BytesIO()
    with ZipFile(stream, "w") as archive:
        for name, contents in entries:
            archive.writestr(name, contents)
    return stream.getvalue()


class ImportTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        (self.root / "tmp").mkdir()

    def send(self, data, name="Prueba.cbz", **kwargs):
        return import_chapter(self.root, name, io.BytesIO(data), len(data), **kwargs)

    def test_valid_formats_and_duplicate(self):
        pairs = [("png", "PNG"), ("jpg", "JPEG"), ("bmp", "BMP"),
                 ("gif", "GIF"), ("webp", "WEBP"), ("avif", "AVIF")]
        pages = [(f"{index:03}.{suffix}", image_bytes(kind)) for index, (suffix, kind) in enumerate(pairs)]
        data = archive_bytes(pages)
        self.assertEqual(self.send(data), "Prueba")
        saved = next((self.root / "local" / "Prueba").iterdir())
        self.assertEqual(saved.read_bytes(), data)
        with self.assertRaises(FileExistsError):
            self.send(data)
        self.assertEqual(saved.read_bytes(), data)

    def test_rejects_fake_png_and_corrupt_or_misnamed_pages(self):
        for pixels in (b"texto", b"", image_bytes()[:-7], image_bytes("JPEG")):
            with self.subTest(pixels=len(pixels)):
                with self.assertRaisesRegex(ValueError, "imagen 2"):
                    self.send(archive_bytes([("first.png", image_bytes()), ("fake.png", pixels)]))
                self.assertFalse((self.root / "local" / "Prueba").exists())

    def test_archive_and_input_limits(self):
        for source, expected in (
            (b"no es un ZIP", "CBZ o ZIP"),
            (archive_bytes([("../page.png", image_bytes())]), "nombre de página"),
            (archive_bytes([("readme.txt", b"texto")]), "2048 imágenes"),
        ):
            with self.assertRaisesRegex(ValueError, expected):
                self.send(source)
        with patch("desktop.import_book.MAX_PIXELS", 10):
            with self.assertRaisesRegex(ValueError, "megapíxeles"):
                self.send(archive_bytes([("page.png", image_bytes())]))

    def test_cancel_preserves_library(self):
        cancel = Event()
        cancel.set()
        with self.assertRaises(InterruptedError):
            self.send(archive_bytes([("page.png", image_bytes())]), cancel=cancel)
        self.assertFalse((self.root / "local" / "Prueba").exists())


class MessageTests(unittest.TestCase):
    def test_silent_local_api_times_out(self):
        release = Event()

        class SilentMotor(BaseHTTPRequestHandler):
            def do_POST(self):
                release.wait(2)

        with HTTPServer(("127.0.0.1", 0), SilentMotor) as server:
            worker = Thread(target=server.handle_request)
            worker.start()
            try:
                with self.assertRaises(TimeoutError) as captured:
                    SuwayomiApi(server.server_port).graphql("{ aboutServer { version } }", timeout=0.2)
                self.assertEqual(motor_error(captured.exception, "client/search")[:2], (504, "timeout"))
            finally:
                release.set()
                worker.join(1)

    def test_engine_search_errors(self):
        cases = [
            (GraphQLError("GraphQL: No search"), (501, "search_unsupported")),
            (GraphQLError("UnknownHostException"), (502, "source_connection")),
            (GraphQLError("Cloudflare bypass currently disabled"), (403, "source_access")),
            (TimeoutError(), (504, "timeout")),
            (ConnectionRefusedError(), (503, "engine_unavailable")),
            (GraphQLError("Fallo de datos"), (502, "engine_error")),
        ]
        for error, expected in cases:
            with self.subTest(error=error):
                self.assertEqual(motor_error(error, "client/search")[:2], expected)
