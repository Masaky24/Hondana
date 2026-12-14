# SPDX-License-Identifier: MPL-2.0
"""Backups in the engine's .tachibk format: create, list, check and restore.

The engine keeps its automatic backups in <data>/backups. Manual backups go to a folder the user
picked in the native window; before every restore a safety copy lands next to the automatic ones.
"""

import http.client
import json
import os
from pathlib import Path
import re
import secrets
import time

from tools.verify_suwayomi import HOST

MAX_BACKUP = 256 * 1024 * 1024
ALL_FLAGS = {"includeManga": True, "includeCategories": True, "includeChapters": True, "includeHistory": True,
             "includeTracking": True, "includeClientData": True, "includeServerSettings": True}
NAME = re.compile(r"[\w.\- ]{1,120}\.tachibk")
STATUS = "state mangaProgress totalManga"


def check_backup(data):
    if not 20 <= len(data) <= MAX_BACKUP or data[:2] != b"\x1f\x8b":
        raise ValueError("El archivo no es un respaldo .tachibk válido.")


class Backups:
    def __init__(self, engine, data_dir, after_restore=None):
        self.engine = engine
        self.after_restore = after_restore
        self.folder = Path(data_dir) / "backups"
        self.pending = {}

    # ----- create ---------------------------------------------------------
    def save_to(self, folder, prefix="Hondana"):
        url = self.engine.graphql("mutation ($input: CreateBackupInput!) { createBackup(input: $input) { url } }",
                                  {"input": {"flags": ALL_FLAGS}}, timeout=300)["createBackup"]["url"]
        if not re.fullmatch(r"/api/graphql/files/backup/[A-Za-z0-9_-]{8,128}\.tachibk", url):
            raise RuntimeError("El motor devolvió una dirección de respaldo inesperada.")
        folder = Path(folder)
        folder.mkdir(parents=True, exist_ok=True)
        name = f"{prefix}_{time.strftime('%Y-%m-%d_%H-%M-%S')}.tachibk"
        target = folder / name
        partial = folder / f".{name}.{secrets.token_hex(4)}.part"
        connection = http.client.HTTPConnection(HOST, self.engine.port, timeout=300)
        try:
            connection.request("GET", url)
            response = connection.getresponse()
            if response.status != 200:
                raise RuntimeError(f"El motor respondió HTTP {response.status} al bajar el respaldo.")
            size = 0
            with partial.open("wb") as handle:
                while block := response.read(256 * 1024):
                    size += len(block)
                    if size > MAX_BACKUP:
                        raise RuntimeError("El respaldo excede 256 MB.")
                    handle.write(block)
            with partial.open("rb") as handle:
                if size < 20 or handle.read(2) != b"\x1f\x8b":
                    raise RuntimeError("El motor no devolvió un respaldo válido.")
            os.replace(partial, target)
        finally:
            connection.close()
            partial.unlink(missing_ok=True)
        return {"name": name, "size": size}

    # ----- list -----------------------------------------------------------
    def listing(self):
        files = []
        if self.folder.is_dir():
            for path in self.folder.glob("*.tachibk"):
                if NAME.fullmatch(path.name) and path.is_file():
                    stat = path.stat()
                    files.append({"name": path.name, "size": stat.st_size, "modified": int(stat.st_mtime * 1000),
                                  "auto": ".auto_" in path.name, "safety": path.name.startswith(("hondana-antes-de-restaurar", "yomu-antes-de-restaurar"))})
        files.sort(key=lambda row: row["modified"], reverse=True)
        return {"folder": str(self.folder), "files": files[:200]}

    def read_named(self, name):
        if not isinstance(name, str) or not NAME.fullmatch(name):
            raise ValueError("Respaldo no válido.")
        path = self.folder / name
        if not path.is_file():
            raise ValueError("Ese respaldo ya no existe.")
        if path.stat().st_size > MAX_BACKUP:
            raise ValueError("El respaldo excede 256 MB.")
        return path.read_bytes()

    # ----- check & restore --------------------------------------------------
    def upload(self, query, data, timeout=120):
        """GraphQL multipart request (the engine's Upload scalar)."""
        check_backup(data)
        boundary = "hondana" + secrets.token_hex(12)
        # The engine only maps files onto top-level variables, so queries take `$backup`.
        operations = json.dumps({"query": query, "variables": {"backup": None}})
        parts = [
            ("operations", None, operations.encode()),
            ("map", None, b'{"0": ["variables.backup"]}'),
            ("0", "respaldo.tachibk", data),
        ]
        body = bytearray()
        for name, filename, content in parts:
            body += f"--{boundary}\r\n".encode()
            disposition = f'form-data; name="{name}"' + (f'; filename="{filename}"' if filename else "")
            body += f"Content-Disposition: {disposition}\r\n".encode()
            body += (b"Content-Type: application/octet-stream\r\n" if filename else b"") + b"\r\n"
            body += content + b"\r\n"
        body += f"--{boundary}--\r\n".encode()
        connection = http.client.HTTPConnection(HOST, self.engine.port, timeout=timeout)
        try:
            connection.request("POST", "/api/graphql", body=bytes(body),
                               headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
            response = connection.getresponse()
            raw = response.read(4 * 1024 * 1024)
        finally:
            connection.close()
        try:
            reply = json.loads(raw)
        except ValueError as error:
            raise RuntimeError(f"El motor respondió HTTP {response.status} al recibir el respaldo.") from error
        if reply.get("errors"):
            raise RuntimeError("El motor rechazó el respaldo: " + str(reply["errors"][0].get("message", ""))[:200])
        return reply["data"]

    def check(self, data):
        result = self.upload("""query ($backup: Upload!) { validateBackup(input: {backup: $backup}) {
            missingSources { id name } missingTrackers { name } } }""", data)["validateBackup"]
        return {"missingSources": [row["name"] for row in result["missingSources"]][:200],
                "missingTrackers": [row["name"] for row in result["missingTrackers"]][:50]}

    def restore(self, data):
        check_backup(data)
        before = {row["id"] for row in self.categories()}
        safety = self.save_to(self.folder, prefix="hondana-antes-de-restaurar")
        result = self.upload("""mutation ($backup: Upload!) { restoreBackup(input: {backup: $backup}) {
            id status { """ + STATUS + """ } } }""", data, timeout=300)["restoreBackup"]
        self.pending[result["id"]] = before
        while len(self.pending) > 20:
            self.pending.pop(next(iter(self.pending)))
        if (result.get("status") or {}).get("state") == "SUCCESS":
            self.tidy(self.pending.pop(result["id"]))
        return {"id": result["id"], "status": result["status"], "safety": safety["name"]}

    def categories(self):
        return self.engine.graphql("{ categories { nodes { id name default mangas { totalCount } } } }",
                                   timeout=20)["categories"]["nodes"]

    def tidy(self, before):
        """The engine re-imports its built-in category as a plain one named "Default"; drop it if new and empty.
        Then let the client rebuild what it keeps outside the engine (custom covers)."""
        if self.after_restore is not None:
            self.after_restore()
        for row in self.categories():
            if (not row["default"] and row["name"].strip().lower() == "default" and row["id"] not in before
                    and row["mangas"]["totalCount"] == 0):
                self.engine.graphql(
                    "mutation ($input: DeleteCategoryInput!) { deleteCategory(input: $input) { category { id } } }",
                    {"input": {"categoryId": row["id"]}}, timeout=20)

    def status(self, restore_id):
        if not isinstance(restore_id, str) or not re.fullmatch(r"[\w-]{1,80}", restore_id):
            raise ValueError("Restauración no válida.")
        status = self.engine.graphql("query ($id: String!) { restoreStatus(id: $id) { " + STATUS + " } }",
                                     {"id": restore_id}, timeout=20)["restoreStatus"]
        if status and status["state"] == "SUCCESS" and restore_id in self.pending:
            self.tidy(self.pending.pop(restore_id))
        return status or {"state": "IDLE", "mangaProgress": 0, "totalManga": 0}
