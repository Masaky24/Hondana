# SPDX-License-Identifier: MPL-2.0
"""Import a local chapter archive without extracting it or replacing a book."""

from pathlib import Path, PurePosixPath
from io import BytesIO
import re
import os
from tempfile import TemporaryDirectory
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile
from zlib import error as CompressionError

from PIL import Image


MAX_UPLOAD = 256 * 1024 * 1024
MAX_PAGE = 32 * 1024 * 1024
MAX_PIXELS = 48_000_000
IMAGE_FORMATS = {
    ".avif": "AVIF", ".bmp": "BMP", ".gif": "GIF",
    ".jpeg": "JPEG", ".jpg": "JPEG", ".png": "PNG", ".webp": "WEBP",
}


def import_chapter(directory, filename, stream, size, cancel=None):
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
                if cancel is not None and cancel.is_set():
                    raise InterruptedError("La aplicación se está cerrando. No se importó el capítulo.")
                block = stream.read(min(remaining, 256 * 1024))
                if not block:
                    raise ValueError("El archivo llegó incompleto. Intenta de nuevo.")
                output.write(block)
                remaining -= len(block)
        validate_archive(archive, cancel)
        if cancel is not None and cancel.is_set():
            raise InterruptedError("La aplicación se está cerrando. No se importó el capítulo.")
        try:
            book.rename(destination)
        except OSError as error:
            if destination.exists():
                raise FileExistsError("Ya hay un título con ese nombre. Renombra el archivo e intenta de nuevo.") from error
            raise
    return title


def validate_archive(path, cancel=None):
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
                suffix = name.suffix.lower()
                if suffix in IMAGE_FORMATS:
                    pages.append((entry, IMAGE_FORMATS[suffix]))
            if not 1 <= len(pages) <= 2048:
                raise ValueError("El archivo debe contener entre 1 y 2048 imágenes compatibles.")
            if sum(entry.file_size for entry in entries) > 512 * 1024 * 1024:
                raise ValueError("El tamaño de los archivos descomprimidos excede 512 MB.")
            for index, (entry, expected) in enumerate(pages, 1):
                if cancel is not None and cancel.is_set():
                    raise InterruptedError("La aplicación se está cerrando. No se importó el capítulo.")
                try:
                    with BytesIO(archive.read(entry)) as content:
                        with Image.open(content, formats=[expected]) as image:
                            if image.width * image.height > MAX_PIXELS:
                                raise ValueError(f"La imagen {index} supera el límite de 48 megapíxeles.")
                            image.verify()
                        content.seek(0)
                        with Image.open(content, formats=[expected]) as image:
                            image.load()
                except Image.DecompressionBombError as error:
                    raise ValueError(f"La imagen {index} supera el límite de 48 megapíxeles.") from error
                except (OSError, SyntaxError, EOFError, BadZipFile, CompressionError) as error:
                    raise ValueError(f"La imagen {index} del archivo está dañada o no se puede leer.") from error
    except (BadZipFile, EOFError, CompressionError) as error:
        raise ValueError("El archivo no es un CBZ o ZIP válido.") from error
