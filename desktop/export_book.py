# SPDX-License-Identifier: MPL-2.0
"""Export chapters as CBZ files into a folder the user picked in the native window.

The page never sends a path: the window registers the chosen folder with the bridge through its
private stdin channel and the page only receives an opaque token for it.
"""

import os
from pathlib import Path
import re
import secrets
from threading import Lock, Thread
from xml.sax.saxutils import escape
from zipfile import ZIP_STORED, ZipFile

EXTENSIONS = {"image/jpeg": "jpg", "image/png": "png", "image/gif": "gif",
              "image/webp": "webp", "image/avif": "avif", "image/bmp": "bmp"}
RESERVED = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}


def safe_name(name, fallback="Sin título"):
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", str(name or "")).strip().rstrip(". ")
    name = name[:120].rstrip(". ") or fallback
    return "_" + name if name.split(".")[0].upper() in RESERVED else name


def comic_info(series, chapter, number, scanlator, pages):
    fields = [("Title", chapter), ("Series", series)]
    if number is not None and number >= 0:
        fields.append(("Number", f"{number:g}"))
    if scanlator:
        fields.append(("Translator", scanlator))
    fields.append(("PageCount", str(pages)))
    body = "".join(f"  <{key}>{escape(str(value))}</{key}>\n" for key, value in fields)
    return ('<?xml version="1.0" encoding="utf-8"?>\n<ComicInfo xmlns:xsd="http://www.w3.org/2001/XMLSchema" '
            'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">\n' + body + "</ComicInfo>\n").encode("utf-8")


class Exporter:
    def __init__(self, graphql, fetch_image, stopping):
        self.graphql = graphql
        self.fetch_image = fetch_image
        self.stopping = stopping
        self.lock = Lock()
        self.folders = {}
        self.job = {"running": False}

    def register_folder(self, token, path):
        path = Path(path)
        if re.fullmatch(r"[0-9a-f]{32}", token) and path.is_absolute() and path.is_dir():
            with self.lock:
                self.folders[token] = path
                while len(self.folders) > 32:
                    self.folders.pop(next(iter(self.folders)))

    def folder(self, token):
        with self.lock:
            folder = self.folders.get(token) if isinstance(token, str) else None
        if folder is None or not folder.is_dir():
            raise ValueError("Elige de nuevo la carpeta de destino.")
        return folder

    def status(self):
        with self.lock:
            return dict(self.job, failed=list(self.job.get("failed", [])))

    def cancel(self):
        with self.lock:
            if self.job.get("running"):
                self.job["cancelled"] = True
        return self.status()

    def start(self, chapter_ids, token):
        with self.lock:
            folder = self.folders.get(token) if isinstance(token, str) else None
            if folder is None or not folder.is_dir():
                raise ValueError("Elige de nuevo la carpeta de destino.")
            if self.job.get("running"):
                raise ValueError("Ya hay una exportación en curso.")
            self.job = {"running": True, "id": secrets.token_hex(6), "total": len(chapter_ids), "done": 0,
                        "written": 0, "skipped": 0, "failed": [], "current": "", "folder": folder.name,
                        "cancelled": False}
            job = self.job
        Thread(target=self._run, args=(list(chapter_ids), folder, job), daemon=True).start()
        return self.status()

    def _run(self, chapter_ids, folder, job):
        try:
            for chapter_id in chapter_ids:
                if self.stopping.is_set() or job["cancelled"]:
                    break
                try:
                    written = self._export(chapter_id, folder, job)
                    with self.lock:
                        job["written" if written else "skipped"] += 1
                except Exception as error:  # one bad chapter must not stop the rest
                    with self.lock:
                        if len(job["failed"]) < 200:
                            job["failed"].append(f"{job['current'] or chapter_id}: {str(error).splitlines()[0][:160]}")
                with self.lock:
                    job["done"] += 1
        finally:
            with self.lock:
                job["running"] = False
                job["current"] = ""

    def _export(self, chapter_id, folder, job):
        result = self.graphql(
            """mutation ($input: FetchChapterPagesInput!) {
                fetchChapterPages(input: $input) { pages chapter { name chapterNumber scanlator manga { title } } }
            }""", {"input": {"chapterId": chapter_id}}, timeout=90,
        )["fetchChapterPages"]
        chapter = result["chapter"]
        series = safe_name(chapter["manga"]["title"])
        name = safe_name(chapter["name"], f"Capítulo {chapter_id}")
        with self.lock:
            job["current"] = f"{series} · {name}"
        paths = result["pages"]
        if not 1 <= len(paths) <= 2048:
            raise RuntimeError("El capítulo no tiene páginas exportables.")
        for path in paths:
            if not re.fullmatch(r"/api/v1/manga/\d+/chapter/\d+/page/\d+", path):
                raise RuntimeError("El motor devolvió una dirección de página inesperada.")
        target_dir = folder / series
        target_dir.mkdir(exist_ok=True)
        target = target_dir / (name + ".cbz")
        if target.exists():
            return False
        partial = target_dir / f".{name}.{secrets.token_hex(4)}.part"
        try:
            with ZipFile(partial, "w", ZIP_STORED) as archive:
                width = max(3, len(str(len(paths))))
                for index, path in enumerate(paths, 1):
                    if self.stopping.is_set() or job["cancelled"]:
                        raise InterruptedError("Exportación cancelada.")
                    with self.fetch_image(path, 32 * 1024 * 1024) as (image, kind, _length):
                        with archive.open(f"{index:0{width}d}.{EXTENSIONS[kind]}", "w") as entry:
                            while block := image.read(256 * 1024):
                                entry.write(block)
                archive.writestr("ComicInfo.xml", comic_info(chapter["manga"]["title"], chapter["name"],
                                                             chapter.get("chapterNumber"), chapter.get("scanlator"),
                                                             len(paths)))
            if target.exists():
                return False
            os.replace(partial, target)
            return True
        finally:
            partial.unlink(missing_ok=True)
