# SPDX-License-Identifier: MPL-2.0
"""Own one Suwayomi process and its data directory on Windows."""

import msvcrt
import os
from pathlib import Path
import subprocess
import time

from tools.verify_suwayomi import HOST, SuwayomiApi, bound_listeners, choose_port, stop_engine


class Engine:
    def __init__(self, bundle: Path, data_dir: Path):
        self.bundle = bundle.resolve()
        self.data_dir = data_dir.resolve()
        self.process = None
        self.lock = None

    def __enter__(self):
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.lock = (self.data_dir / ".yomu.lock").open("a+b")
        try:
            msvcrt.locking(self.lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as error:
            self.lock.close()
            self.lock = None
            raise RuntimeError("Yomu-Mihon ya está usando esta biblioteca.") from error
        return self

    def start(self):
        if self.lock is None or self.process is not None:
            raise RuntimeError("El gestor de Suwayomi requiere una sesión exclusiva.")
        java = self.bundle / "jre" / "bin" / "java.exe"
        jar = self.bundle / "bin" / "Suwayomi-Server.jar"
        if not java.is_file() or not jar.is_file():
            raise RuntimeError("Falta el paquete x64 de Suwayomi Server.")
        launcher = Path(__file__).with_name("jvm-classes")
        if not (launcher / "YomuEngine.class").is_file():
            raise RuntimeError("Falta el iniciador de Suwayomi. Reinstala el cliente.")
        temp_dir = self.data_dir / "tmp"
        temp_dir.mkdir(exist_ok=True)
        port = choose_port(0)
        prefix = "suwayomi.tachidesk.config.server."
        settings = {
            "rootDir": self.data_dir,
            "ip": HOST,
            "port": port,
            "systemTrayEnabled": "false",
            "initialOpenInBrowserEnabled": "false",
            "webUIEnabled": "false",
            "authMode": "NONE",
            "globalUpdateInterval": 0,
        }
        args = [java, f"-Djava.io.tmpdir={temp_dir}"]
        args.extend(f"-D{prefix}{setting}={value}" for setting, value in settings.items())
        args.extend(("-cp", os.pathsep.join((str(launcher), str(jar))), "YomuEngine"))
        startup = subprocess.STARTUPINFO()
        startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        startup.wShowWindow = subprocess.SW_HIDE
        started = time.monotonic()
        with (self.data_dir / "inicio-motor.log").open("wb") as log:
            self.process = subprocess.Popen(
                args, cwd=self.data_dir, stdin=subprocess.PIPE, stdout=log,
                stderr=subprocess.STDOUT, startupinfo=startup,
                creationflags=subprocess.CREATE_NEW_CONSOLE,
            )
        SuwayomiApi(port).wait_until_ready(self.process, started)
        if bound_listeners(port) != [(f"{HOST}:{port}", self.process.pid)]:
            raise RuntimeError("No se pudo verificar el puerto local de Suwayomi.")
        return port

    def __exit__(self, error_type, error, traceback):
        try:
            if self.process is not None:
                self.process.stdin.close()
                try:
                    self.process.wait(timeout=35)
                except subprocess.TimeoutExpired:
                    stop_engine(self.process)
                    raise RuntimeError("Suwayomi superó el plazo del cierre ordenado.")
        except RuntimeError as stop_error:
            if error is None:
                raise
            error.add_note(str(stop_error))
        finally:
            self.lock.close()
            self.lock = None
