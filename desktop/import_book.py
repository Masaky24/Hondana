# SPDX-License-Identifier: MPL-2.0
"""Import a local chapter archive without extracting it or replacing a book."""

from pathlib import Path, PurePosixPath
import re
import os
from tempfile import TemporaryDirectory
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile


MAX_UPLOAD = 256 * 1024 * 1024
MAX_PAGE = 32 * 1024 * 1024
IMAGE_SUFFIXES = {".avif", ".bmp", ".gif", ".jpeg", ".jpg", ".png", ".webp"}


def import_chapter(directory, filename, stream, size):
    path = Path(filename)
    title = path.stem.strip()
    if (path.suffix.lower() not in {".cbz", ".zip"} or not 1 <= len(title) <= 120
            or not re.fullmatch(r'[^<>:"/\\|?*\x00-\x1f]+', filename)
            or title.endswith(".") or os.path.isreserved(title)):
        raise ValueError("Elige un archivo CBZ o ZIP con un nombre de título válido.")
    if not 1 <= size <= MAX_UPLOAD:
        raise ValueError("El archivo debe pesar entre 1 byte y 256 MB.")

    library = directory / "local"
    library.mkdir(exist_ok=True)
    destination = library / title
    with TemporaryDirectory(prefix="importacion-", dir=directory / "tmp") as staging:
        book = Path(staging) / "libro"
        book.mkdir()
        archive = book / "Capítulo 01.cbz"
        with archive.open("wb") as output:
            remaining = size
            while remaining:
                block = stream.read(min(remaining, 256 * 1024))
                if not block:
                    raise ValueError("El archivo llegó incompleto. Intenta de nuevo.")
                output.write(block)
                remaining -= len(block)
        validate_archive(archive)
        try:
            book.rename(destination)
        except OSError as error:
            if destination.exists():
                raise FileExistsError("Ya hay un título con ese nombre. Renombra el archivo e intenta de nuevo.") from error
            raise
    return title


def validate_archive(path):
    try:
        with ZipFile(path) as archive:
            entries = archive.infolist()
            if not 1 <= len(entries) <= 4096:
                raise ValueError("El archivo contiene demasiadas entradas o está vacío.")
            pages = []
            for entry in entries:
                name = PurePosixPath(entry.filename)
                if (name.is_absolute() or ".." in name.parts
                        or "\\" in entry.filename or ":" in entry.filename):
                    raise ValueError("El ZIP contiene un nombre de página inválido.")
                if entry.is_dir():
                    continue
                if (entry.flag_bits & 1 or entry.compress_type not in {ZIP_STORED, ZIP_DEFLATED}
                        or entry.file_size > MAX_PAGE):
                    raise ValueError("El ZIP tiene páginas cifradas, muy grandes o con compresión incompatible.")
                if name.suffix.lower() in IMAGE_SUFFIXES and entry.file_size > 0:
                    pages.append(entry)
            if not 1 <= len(pages) <= 2048:
                raise ValueError("El archivo debe contener entre 1 y 2048 imágenes compatibles.")
            if sum(entry.file_size for entry in entries) > 512 * 1024 * 1024:
                raise ValueError("El tamaño de los archivos descomprimidos excede 512 MB.")
    except BadZipFile as error:
        raise ValueError("El archivo no es un CBZ o ZIP válido.") from error
