# SPDX-License-Identifier: MPL-2.0
from contextlib import contextmanager
import io
from pathlib import Path
import tempfile
from threading import Event
import time
import unittest
from zipfile import ZipFile

from PIL import Image

from desktop.export_book import Exporter, comic_info, safe_name


def jpeg():
    content = io.BytesIO()
    Image.new("RGB", (9, 9), "red").save(content, format="JPEG")
    return content.getvalue()


class ExportTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.image = jpeg()

        def graphql(query, variables=None, timeout=None):
            chapter = variables["input"]["chapterId"]
            if chapter == 99:
                raise RuntimeError("fuente caída")
            return {"fetchChapterPages": {
                "pages": [f"/api/v1/manga/1/chapter/{chapter}/page/{i}" for i in range(3)],
                "chapter": {"name": f"Capítulo {chapter}: ¿fin?", "chapterNumber": float(chapter),
                            "scanlator": "Grupo", "manga": {"title": "Serie <prueba>"}}}}

        @contextmanager
        def fetch_image(path, limit):
            yield io.BytesIO(self.image), "image/jpeg", len(self.image)

        self.exporter = Exporter(graphql, fetch_image, Event())
        self.token = "a" * 32
        self.exporter.register_folder(self.token, str(self.root))

    def wait(self):
        for _ in range(200):
            status = self.exporter.status()
            if not status["running"]:
                return status
            time.sleep(0.02)
        self.fail("La exportación no terminó")

    def test_chapters_become_cbz_files_with_metadata(self):
        self.exporter.start([1, 2, 99], self.token)
        status = self.wait()
        self.assertEqual((status["written"], status["skipped"], len(status["failed"])), (2, 0, 1))
        folder = self.root / "Serie _prueba_"
        self.assertEqual(sorted(p.name for p in folder.iterdir()), ["Capítulo 1_ ¿fin_.cbz", "Capítulo 2_ ¿fin_.cbz"])
        with ZipFile(folder / "Capítulo 1_ ¿fin_.cbz") as archive:
            self.assertEqual(archive.namelist(), ["001.jpg", "002.jpg", "003.jpg", "ComicInfo.xml"])
            info = archive.read("ComicInfo.xml").decode()
            self.assertIn("<Series>Serie &lt;prueba&gt;</Series>", info)
            self.assertIn("<Number>1</Number>", info)
        # Exporting again skips what exists.
        self.exporter.start([1], self.token)
        self.assertEqual(self.wait()["skipped"], 1)

    def test_unknown_folders_and_paths_are_refused(self):
        for token in ("b" * 32, None, "../x", 5):
            with self.subTest(token=token), self.assertRaises(ValueError):
                self.exporter.start([1], token)
        self.exporter.register_folder("c" * 32, "relativa")
        self.exporter.register_folder("no es token", str(self.root))
        self.assertEqual(set(self.exporter.folders), {self.token})

    def test_names_are_safe_for_windows(self):
        self.assertEqual(safe_name('a/b\\c:d*e?"f<g>h|'), "a_b_c_d_e__f_g_h_")
        self.assertEqual(safe_name("CON"), "_CON")
        self.assertEqual(safe_name("  ...  "), "Sin título")
        self.assertEqual(len(safe_name("x" * 300)), 120)
        self.assertIn(b"<Number>10.5</Number>", comic_info("S", "C", 10.5, None, 3))
