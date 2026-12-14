# SPDX-License-Identifier: MPL-2.0
"""Run the v0.1.0 Suwayomi contract check on Windows with generated content."""

import argparse
import ctypes
import hashlib
import http.client
import json
import os
from pathlib import Path
import socket
import struct
import subprocess
import sys
import tempfile
import time
from urllib.parse import urlsplit
import zlib
from ctypes import wintypes


ENGINE_VERSION = "v2.4.2373"
HOST = "127.0.0.1"
TITLE = "Hondana Mihon prueba local"
PAGE_COUNT = 3


class ProcessEntry(ctypes.Structure):
    _fields_ = [
        ("size", wintypes.DWORD), ("usage", wintypes.DWORD), ("pid", wintypes.DWORD),
        ("heap", ctypes.c_size_t), ("module", wintypes.DWORD), ("threads", wintypes.DWORD),
        ("parent", wintypes.DWORD), ("priority", wintypes.LONG), ("flags", wintypes.DWORD),
        ("executable", wintypes.WCHAR * 260),
    ]


def process_parents(kernel32):
    kernel32.CreateToolhelp32Snapshot.argtypes = [wintypes.DWORD, wintypes.DWORD]
    kernel32.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
    kernel32.Process32FirstW.argtypes = [wintypes.HANDLE, ctypes.POINTER(ProcessEntry)]
    kernel32.Process32NextW.argtypes = kernel32.Process32FirstW.argtypes
    kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
    snapshot = kernel32.CreateToolhelp32Snapshot(0x00000002, 0)
    if snapshot == ctypes.c_void_p(-1).value:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        entry = ProcessEntry(size=ctypes.sizeof(ProcessEntry))
        if not kernel32.Process32FirstW(snapshot, ctypes.byref(entry)):
            raise ctypes.WinError(ctypes.get_last_error())
        parents = {entry.pid: entry.parent}
        while kernel32.Process32NextW(snapshot, ctypes.byref(entry)):
            parents[entry.pid] = entry.parent
        return parents
    finally:
        kernel32.CloseHandle(snapshot)


def belongs_to_process(pid, root, parents):
    visited = set()
    while pid and pid not in visited:
        if pid == root:
            return True
        visited.add(pid)
        pid = parents.get(pid)
    return False


def send_console_interrupt(pid):
    """Signal the private console shared by Java and its verified descendants."""
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    if not kernel32.FreeConsole():
        raise ctypes.WinError(ctypes.get_last_error())
    if not kernel32.AttachConsole(pid):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        if not kernel32.SetConsoleCtrlHandler(None, True):
            raise ctypes.WinError(ctypes.get_last_error())

        process_ids = (wintypes.DWORD * 128)()
        count = kernel32.GetConsoleProcessList(process_ids, len(process_ids))
        if not 2 <= count <= len(process_ids):
            raise RuntimeError("No se pudo verificar la consola privada de Suwayomi.")
        attached = set(process_ids[:count])
        helper = os.getpid()
        if not {pid, helper}.issubset(attached):
            raise RuntimeError("No se encontró Suwayomi en la consola privada.")
        other = attached - {pid, helper}
        if other:
            parents = process_parents(kernel32)
            if not all(belongs_to_process(child, pid, parents) for child in other):
                raise RuntimeError("La consola de Suwayomi incluye un proceso ajeno.")
        if not kernel32.GenerateConsoleCtrlEvent(0, 0):
            raise ctypes.WinError(ctypes.get_last_error())
    finally:
        kernel32.FreeConsole()


def choose_port(requested_port):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        try:
            listener.bind((HOST, requested_port))
        except OSError as error:
            if requested_port and error.winerror in (10013, 10048):
                raise RuntimeError(f"El puerto local {requested_port} está ocupado o bloqueado.") from error
            raise
        return listener.getsockname()[1]


def make_fixture(data_dir):
    chapter = data_dir / "local" / TITLE / "Capitulo 01"
    chapter.mkdir(parents=True)
    png_signature = bytes.fromhex("89504e470d0a1a0a")

    def png_chunk(kind, payload):
        return (
            struct.pack(">I", len(payload))
            + kind
            + payload
            + struct.pack(">I", zlib.crc32(kind + payload))
        )

    digests = []
    for page in range(1, PAGE_COUNT + 1):
        header = struct.pack(">IIBBBBB", 12, 16, 8, 2, 0, 0, 0)
        row = b"\x00" + bytes((page * 60, 90, 140)) * 12
        image = (
            png_signature
            + png_chunk(b"IHDR", header)
            + png_chunk(b"IDAT", zlib.compress(row * 16))
            + png_chunk(b"IEND", b"")
        )
        (chapter / f"{page:03}.png").write_bytes(image)
        digests.append(hashlib.sha256(image).hexdigest())
    return digests


class GraphQLError(RuntimeError):
    pass


class SuwayomiApi:
    def __init__(self, port):
        self.port = port

    def request(self, path, payload=None, *, timeout=10):
        target = urlsplit(path)
        if target.scheme or target.netloc or not target.path.startswith("/api/"):
            raise RuntimeError("Suwayomi devolvió una ruta fuera de su API local.")

        connection = http.client.HTTPConnection(HOST, self.port, timeout=timeout)
        try:
            if payload is None:
                connection.request("GET", path)
            else:
                body = json.dumps(payload).encode("utf-8")
                connection.request(
                    "POST", path, body=body, headers={"Content-Type": "application/json"}
                )
            response = connection.getresponse()
            if response.status != 200:
                raise RuntimeError(f"Suwayomi respondió HTTP {response.status} a {target.path}.")
            data = response.read(2 * 1024 * 1024 + 1)
            if len(data) > 2 * 1024 * 1024:
                raise RuntimeError("La respuesta excede el límite de esta prueba.")
            return data
        finally:
            connection.close()

    def graphql(self, query, variables=None, *, timeout=10):
        try:
            data = json.loads(self.request(
                "/api/graphql", {"query": query, "variables": variables or {}}, timeout=timeout
            ))
        except (UnicodeError, json.JSONDecodeError) as error:
            raise GraphQLError("Suwayomi respondió con JSON inválido.") from error
        if not isinstance(data, dict):
            raise GraphQLError("Suwayomi devolvió una respuesta inesperada.")
        if data.get("errors"):
            raise GraphQLError(f"GraphQL: {data['errors'][0]['message']}")
        if data.get("data") is None:
            raise GraphQLError("Suwayomi no devolvió datos.")
        return data["data"]

    def wait_until_ready(self, process, started, deadline=75, cancel=None):
        while time.monotonic() - started < deadline:
            if cancel is not None and cancel.is_set():
                raise InterruptedError("Se canceló el arranque de Suwayomi.")
            if process.poll() is not None:
                raise RuntimeError(f"Suwayomi salió durante el arranque ({process.returncode}).")
            try:
                about = self.graphql("{ aboutServer { version } }", timeout=2)
                version = about["aboutServer"]["version"]
                if version != ENGINE_VERSION:
                    raise RuntimeError(f"Se esperaba Suwayomi {ENGINE_VERSION}, respondió {version}.")
                return time.monotonic() - started
            except (OSError, http.client.HTTPException):
                if cancel is None:
                    time.sleep(0.3)
                else:
                    cancel.wait(0.3)
        raise RuntimeError("Suwayomi no respondió antes del límite de arranque.")

    def read_fixture(self):
        results = self.graphql(
            """mutation ($input: FetchSourceMangaInput!) {
                fetchSourceManga(input: $input) { mangas { id title } }
            }""",
            {"input": {"source": "0", "type": "SEARCH", "page": 1, "query": TITLE}},
        )["fetchSourceManga"]["mangas"]
        if len(results) != 1 or results[0]["title"] != TITLE:
            raise RuntimeError("La búsqueda no devolvió exactamente el título de prueba.")

        chapters = self.graphql(
            """mutation ($input: FetchMangaAndChaptersInput!) {
                fetchMangaAndChapters(input: $input) { chapters { id name } }
            }""",
            {"input": {"id": results[0]["id"], "fetchManga": True, "fetchChapters": True}},
        )["fetchMangaAndChapters"]["chapters"]
        if len(chapters) != 1:
            raise RuntimeError("El título de prueba no devolvió un único capítulo.")

        pages = self.graphql(
            """mutation ($input: FetchChapterPagesInput!) {
                fetchChapterPages(input: $input) { pages }
            }""",
            {"input": {"chapterId": chapters[0]["id"]}},
        )["fetchChapterPages"]["pages"]
        return [hashlib.sha256(self.request(page)).hexdigest() for page in pages]


def bound_listeners(port):
    netstat = Path(os.environ["SystemRoot"]) / "System32" / "netstat.exe"
    output = subprocess.check_output(
        [netstat, "-ano"], text=True, errors="replace",
        timeout=10, creationflags=subprocess.CREATE_NO_WINDOW,
    )
    listeners = []
    for line in output.splitlines():
        columns = line.split()
        if (len(columns) == 5 and columns[0] == "TCP"
                and columns[1].endswith(f":{port}") and columns[2].endswith(":0")):
            listeners.append((columns[1], int(columns[4])))
    return listeners


def stop_engine(process):
    if process.poll() is not None:
        return
    try:
        subprocess.run(
            [sys.executable, __file__, "--interrupt-private-console", str(process.pid)],
            check=True, timeout=10, capture_output=True, text=True,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        process.wait(timeout=20)
    except (OSError, subprocess.SubprocessError) as error:
        if process.poll() is None:
            process.kill()
            process.wait(timeout=10)
        details = getattr(error, "stderr", None) or str(error)
        raise RuntimeError(f"Fallo al solicitar el cierre de Suwayomi: {details.strip()}") from error


def run(bundle, scratch, requested_port):
    java = bundle / "jre" / "bin" / "java.exe"
    jar = bundle / "bin" / "Suwayomi-Server.jar"
    if not java.is_file() or not jar.is_file():
        raise RuntimeError("La ruta no contiene el paquete Windows x64 de Suwayomi.")
    if scratch.is_relative_to(Path(__file__).resolve().parents[1]):
        raise RuntimeError("Los datos de prueba deben quedar fuera del repositorio.")

    port = choose_port(requested_port)
    scratch.mkdir(parents=True, exist_ok=True)
    data_dir = Path(tempfile.mkdtemp(prefix="suwayomi-", dir=scratch))
    print(f"Datos y registro de esta ejecución: {data_dir}", flush=True)
    expected_pages = make_fixture(data_dir)
    temp_dir = data_dir / "tmp"
    temp_dir.mkdir()
    config = "suwayomi.tachidesk.config.server."
    startup = subprocess.STARTUPINFO()
    startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    startup.wShowWindow = subprocess.SW_HIDE

    with (data_dir / "process.log").open("wb") as log:
        started = time.monotonic()
        process = subprocess.Popen(
            [
                java, "-Djava.awt.headless=true", f"-Djava.io.tmpdir={temp_dir}",
                f"-D{config}rootDir={data_dir}", f"-D{config}ip={HOST}",
                f"-D{config}port={port}", f"-D{config}systemTrayEnabled=false",
                f"-D{config}initialOpenInBrowserEnabled=false", f"-D{config}webUIEnabled=false",
                f"-D{config}authMode=NONE", f"-D{config}kcefEnabled=false",
                f"-D{config}backupInterval=0", f"-D{config}globalUpdateInterval=0",
                "-jar", jar,
            ],
            cwd=data_dir, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
            creationflags=subprocess.CREATE_NEW_CONSOLE, startupinfo=startup,
        )
        api = SuwayomiApi(port)
        try:
            startup_time = api.wait_until_ready(process, started)
            if bound_listeners(port) != [(f"{HOST}:{port}", process.pid)]:
                raise RuntimeError("El puerto no pertenece exclusivamente a Suwayomi en loopback.")
            if api.read_fixture() != expected_pages:
                raise RuntimeError("Las páginas recibidas difieren en cantidad, contenido u orden.")
            print(f"Suwayomi {ENGINE_VERSION} listo en {startup_time:.2f} s y ligado a {HOST}:{port}.")
            print(f"Búsqueda, capítulo y {PAGE_COUNT} páginas verificadas por SHA-256.")
        except BaseException as error:
            try:
                stop_engine(process)
            except RuntimeError as stop_error:
                error.add_note(str(stop_error))
            raise
        else:
            stop_engine(process)

    if bound_listeners(port):
        raise RuntimeError("El puerto de prueba sigue en escucha tras cerrar el motor.")
    log_text = (data_dir / "process.log").read_text(encoding="utf-8", errors="replace")
    if "Javalin has stopped" not in log_text:
        raise RuntimeError("El registro no confirmó la ejecución del cierre de Javalin.")
    print(f"Cierre ordenado de Javalin confirmado. PID {process.pid} finalizado y puerto liberado.")


def main():
    if sys.platform != "win32":
        raise SystemExit("Esta comprobación requiere Windows.")

    if len(sys.argv) == 3 and sys.argv[1] == "--interrupt-private-console":
        try:
            send_console_interrupt(int(sys.argv[2]))
        except (OSError, RuntimeError, ValueError) as error:
            raise SystemExit(str(error)) from None
        return

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", type=Path, required=True)
    parser.add_argument("--scratch", type=Path, required=True)
    parser.add_argument("--port", type=int, default=0, help="Puerto de prueba (0 = automático).")
    args = parser.parse_args()
    if not 0 <= args.port <= 65535:
        parser.error("--port debe estar entre 0 y 65535.")

    try:
        run(args.bundle.resolve(), args.scratch.resolve(), args.port)
    except (OSError, RuntimeError, http.client.HTTPException, ValueError, KeyError) as error:
        for note in getattr(error, "__notes__", ()):
            print(note, file=sys.stderr)
        raise SystemExit(f"Prueba fallida: {error}") from None


if __name__ == "__main__":
    main()
