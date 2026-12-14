# SPDX-License-Identifier: MPL-2.0
"""Own one Suwayomi process and its data directory on Windows."""

import msvcrt
import os
from pathlib import Path
import subprocess
from threading import Thread
import time

from tools.verify_suwayomi import HOST, SuwayomiApi, bound_listeners, choose_port


MOTOR_LOG_LIMIT = 2 * 1024 * 1024


def copy_motor_output(source, path):
    backup = path.with_suffix(".log.1")
    with source:
        try:
            while True:
                with path.open("wb") as output:
                    remaining = MOTOR_LOG_LIMIT
                    while remaining:
                        chunk = source.read1(min(remaining, 64 * 1024))
                        if not chunk:
                            return
                        output.write(chunk)
                        output.flush()
                        remaining -= len(chunk)
                path.replace(backup)
        except OSError:
            # Keep the pipe draining when the profile cannot store logs.
            while source.read1(64 * 1024):
                pass


class Engine:
    def __init__(self, bundle: Path, data_dir: Path):
        self.bundle = bundle.resolve()
        self.data_dir = data_dir.resolve()
        self.process = None
        self.lock = None
        self.log_worker = None

    def __enter__(self):
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.lock = (self.data_dir / ".yomu.lock").open("a+b")
        try:
            msvcrt.locking(self.lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as error:
            self.lock.close()
            self.lock = None
            raise RuntimeError("Hondana ya está usando esta biblioteca.") from error
        return self

    def start(self, cancel=None):
        if self.lock is None or self.process is not None:
            raise RuntimeError("El gestor de Suwayomi requiere una sesión exclusiva.")
        java = self.bundle / "jre" / "bin" / "java.exe"
        jar = self.bundle / "bin" / "Suwayomi-Server.jar"
        if not java.is_file() or not jar.is_file():
            raise RuntimeError("Falta el paquete x64 de Suwayomi Server.")
        launcher = Path(__file__).with_name("jvm-classes")
        if not (launcher / "HondanaEngine.class").is_file():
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
        args.extend(("-cp", os.pathsep.join((str(launcher), str(jar))), "HondanaEngine"))
        startup = subprocess.STARTUPINFO()
        startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        startup.wShowWindow = subprocess.SW_HIDE
        started = time.monotonic()
        self.process = subprocess.Popen(
            args, cwd=self.data_dir, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT, startupinfo=startup,
            creationflags=subprocess.CREATE_NEW_CONSOLE,
        )
        self.log_worker = Thread(target=copy_motor_output,
                                 args=(self.process.stdout, self.data_dir / "inicio-motor.log"),
                                 daemon=True)
        self.log_worker.start()
        SuwayomiApi(port).wait_until_ready(self.process, started, cancel=cancel)
        if cancel is not None and cancel.is_set():
            raise InterruptedError("Se canceló el arranque de Suwayomi.")
        if bound_listeners(port) != [(f"{HOST}:{port}", self.process.pid)]:
            raise RuntimeError("No se pudo verificar el puerto local de Suwayomi.")
        return port

    def __exit__(self, error_type, error, traceback):
        try:
            if self.process is not None:
                self.process.stdin.close()
                try:
                    self.process.wait(timeout=12)
                except subprocess.TimeoutExpired:
                    self.process.kill()
                    self.process.wait(timeout=3)
                    raise RuntimeError("Suwayomi excedió el plazo de cierre. Se detuvo el motor de esta sesión.")
                finally:
                    self.log_worker.join(timeout=0.8)
        except RuntimeError as stop_error:
            if error is None:
                raise
            error.add_note(str(stop_error))
        finally:
            self.lock.close()
            self.lock = None
