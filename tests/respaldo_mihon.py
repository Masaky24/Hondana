# SPDX-License-Identifier: MPL-2.0
"""Integration test. Build a .tachibk shaped like Mihon's (fields of mihon BackupManga/Chapter/Category/History,
including ones Suwayomi does not know) and restore it through the Hondana bridge classes.
Written from Mihon's backup models; a real phone backup is still the final check.
Run: set HONDANA_TEST_PACKAGE=<package>; <package>\\python\\python.exe -X utf8 -B tests/respaldo_mihon.py"""
import gzip, sys, time
from pathlib import Path
from threading import Event

def varint(n):
    n &= (1 << 64) - 1; out = bytearray()
    while True:
        b = n & 0x7f; n >>= 7
        out.append(b | (0x80 if n else 0))
        if not n: return bytes(out)
def key(f, wt): return varint((f << 3) | wt)
def V(f, n): return key(f, 0) + varint(n)
def S(f, s): b = s.encode() if isinstance(s, str) else s; return key(f, 2) + varint(len(b)) + b
def F32(f, x):
    import struct; return key(f, 5) + struct.pack("<f", x)

now = int(time.time() * 1000)
def chapter(i, read):
    return (S(1, f"/cap-{i}") + S(2, f"Capítulo {i}") + S(3, "Scan X") + V(4, read) + V(5, i == 2)
            + V(6, 0) + V(7, now) + V(8, now - i * 86400000) + F32(9, float(i)) + V(10, 10 - i)
            + V(11, now) + V(12, 3))
def manga(source, url, title, chapters, history_urls, cats):
    m = (V(1, source) + S(2, url) + S(3, title) + S(4, "Artista") + S(5, "Autor") + S(6, "Descripción")
         + S(7, "Acción") + S(7, "Drama") + V(8, 1) + S(9, "https://example.invalid/c.jpg") + V(13, now) + V(14, 0))
    for c in chapters: m += S(16, c)
    for c in cats: m += V(17, c)
    m += V(100, 1) + V(101, 0) + V(103, 1)
    for u in history_urls: m += S(104, S(1, u) + V(2, now) + V(3, 120000))
    m += V(105, 0) + V(106, now) + V(107, now) + S(108, "Scan Y") + V(109, 7) + S(110, "nota") + V(111, 1)
    return m
local = manga(0, "Serie Mihon Local", "Serie Mihon Local",
              [chapter(i, i < 3) for i in range(1, 6)], ["/cap-2"], [1])
remote = manga(2499283573021220255, "/manga/abc", "Serie De Fuente Ajena", [chapter(1, 1)], [], [2])
backup = S(1, local) + S(1, remote)
backup += S(2, S(1, "Leyendo") + V(2, 1) + V(100, 0) + V(3, 11))
backup += S(2, S(1, "Pendientes") + V(2, 2) + V(100, 0) + V(3, 12))
backup += S(101, S(1, "MangaDex (ES)") + V(2, 2499283573021220255))
backup += S(104, S(1, "pref_x") + S(2, S(1, b"eu.kanade.tachiyomi.data.backup.models.IntPreferenceValue") + S(2, V(1, 5))))
data = gzip.compress(backup)

import os, shutil, tempfile
from desktop.engine import Engine
from desktop.server import ReaderApi
from desktop.backup import Backups

def main():
    pkg = Path(os.environ.get("HONDANA_TEST_PACKAGE") or sys.argv[1])
    prof = Path(tempfile.mkdtemp(prefix="respaldo-mihon-", dir=pkg.parent / "pruebas" if (pkg.parent / "pruebas").is_dir() else None))
    try:
        with Engine(pkg / "runtime" / "suwayomi", prof) as engine:
            api = ReaderApi(engine.start(Event()), "/x/", prof / "tmp")
            b = Backups(api.engine, prof, after_restore=api.restore_covers)
            assert b.check(data) == {"missingSources": ["MangaDex (ES)"], "missingTrackers": []}, b.check(data)
            r = b.restore(data)
            for _ in range(90):
                st = b.status(r["id"])
                if st["state"] in ("SUCCESS", "FAILURE"): break
                time.sleep(1)
            assert st["state"] == "SUCCESS", st
            lib = api.engine.graphql("""{ mangas(condition:{inLibrary:true}) { nodes { title
                categories { nodes { name } } chapters { nodes { name isRead isBookmarked } } } }
                categories { nodes { name default } } }""")
            series = {m["title"]: m for m in lib["mangas"]["nodes"]}
            local = series["Serie Mihon Local"]
            assert [c["name"] for c in local["categories"]["nodes"]] == ["Leyendo"]
            states = {c["name"]: (c["isRead"], c["isBookmarked"]) for c in local["chapters"]["nodes"]}
            assert states["Capítulo 1"] == (True, False) and states["Capítulo 2"] == (True, True)
            assert states["Capítulo 3"] == (False, False)
            assert [c["name"] for c in series["Serie De Fuente Ajena"]["categories"]["nodes"]] == ["Pendientes"]
            names = sorted((c["name"], c["default"]) for c in lib["categories"]["nodes"])
            assert names == [("Default", True), ("Leyendo", False), ("Pendientes", False)], names
        print("PASS: respaldo con formato de Mihon (campos desconocidos, categorías por orden, leídos, marcadores, fuente faltante).")
    finally:
        shutil.rmtree(prof, ignore_errors=True)

if __name__ == "__main__":
    main()
