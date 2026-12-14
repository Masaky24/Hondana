# SPDX-License-Identifier: MPL-2.0
"""Import a local chapter archive without extracting it or replacing a book."""

from pathlib import Path, PurePosixPath
from io import BytesIO
import re
import os
import shutil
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
# The extension only says "this is a page": downloaders often save WEBP as .jpg, so the real
# format is read from the content, but only these decoders are ever used.
ALLOWED_FORMATS = sorted(set(IMAGE_FORMATS.values()))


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
        write_series_cover(book, archive)
        try:
            book.rename(destination)
        except OSError as error:
            if destination.exists():
                raise FileExistsError("Ya hay un título con ese nombre. Renombra el archivo e intenta de nuevo.") from error
            raise
    return title


def check_image(data):
    """Decode an uploaded image fully; raise ValueError unless it is a sane, known image."""
    if not 1 <= len(data) <= 8 * 1024 * 1024:
        raise ValueError("La imagen debe pesar entre 1 byte y 8 MB.")
    try:
        with Image.open(BytesIO(data), formats=ALLOWED_FORMATS) as image:
            if image.width * image.height > MAX_PIXELS:
                raise ValueError("La imagen supera el límite de 48 megapíxeles.")
            image.verify()
        with Image.open(BytesIO(data), formats=ALLOWED_FORMATS) as image:
            image.load()
    except Image.DecompressionBombError as error:
        raise ValueError("La imagen supera el límite de 48 megapíxeles.") from error
    except (OSError, SyntaxError, EOFError) as error:
        raise ValueError("El archivo no es una imagen válida.") from error


def cover_jpeg(data):
    """A checked upload turned into a modest JPEG (at most 400x600) that fits in a backup."""
    check_image(data)
    with Image.open(BytesIO(data), formats=ALLOWED_FORMATS) as image:
        image.seek(0)
        picture = image.convert("RGBA")
    picture.thumbnail((400, 600), Image.LANCZOS)
    flat = Image.new("RGB", picture.size, (16, 17, 22))
    flat.paste(picture, mask=picture.getchannel("A"))
    out = BytesIO()
    flat.save(out, format="JPEG", quality=82, optimize=True)
    return out.getvalue()


SERIES_CHAPTERS = 5000
DOWNLOAD_SUFFIX = re.compile(r"_[0-9a-f]{6}$")  # Mihon adds a short hash to downloaded chapters


def _valid_name(name):
    return (1 <= len(name) <= 120 and re.fullmatch(r'[^<>:"/\\|?*\x00-\x1f]+', name)
            and not name.endswith(".") and not name.startswith(" ") and not os.path.isreserved(name))


def import_series_chapter(directory, series, filename, stream, size, cancel=None):
    """Add one chapter archive to a local series folder, creating the series if needed.

    Returns {"chapter": name, "skipped": bool}. A chapter already present with the same size is
    skipped, so an interrupted folder import can simply be repeated.
    """
    series = (series or "").strip()
    filename = filename or ""
    if not _valid_name(filename):  # check the raw text: Path() would hide "../" or "x:" prefixes
        raise ValueError("Cada capítulo debe ser un archivo CBZ o ZIP con un nombre válido.")
    path = Path(filename)
    stem = path.stem.strip()
    if not _valid_name(series):
        raise ValueError("El nombre de la serie no es válido.")
    if path.suffix.lower() not in {".cbz", ".zip"} or not _valid_name(stem) or not _valid_name(path.name):
        raise ValueError("Cada capítulo debe ser un archivo CBZ o ZIP con un nombre válido.")
    if not 1 <= size <= MAX_UPLOAD:
        raise ValueError("Cada capítulo debe pesar entre 1 byte y 256 MB.")

    library = directory / "local"
    library.mkdir(exist_ok=True)
    folder = library / series
    clean = DOWNLOAD_SUFFIX.sub("", stem).strip() or stem
    names = [clean] if clean == stem else [clean, stem]
    destination = None
    for name in names:
        candidate = folder / (name + ".cbz")
        if candidate.exists():
            if candidate.stat().st_size == size:
                _discard(stream, size, cancel)
                return {"chapter": name, "skipped": True}
            continue
        destination = candidate
        break
    if destination is None:
        raise FileExistsError(f"Ya hay otro capítulo llamado «{stem}» en la serie.")
    if folder.exists() and sum(1 for _ in folder.glob("*.cbz")) >= SERIES_CHAPTERS:
        raise ValueError("La serie ya tiene el máximo de capítulos permitido.")
    if shutil.disk_usage(library).free < size + 512 * 1024 * 1024:
        raise OSError("No queda espacio suficiente en el disco.")

    (directory / "tmp").mkdir(exist_ok=True)
    with TemporaryDirectory(prefix="importacion-", dir=directory / "tmp") as staging:
        archive = Path(staging) / "capitulo.cbz"
        _receive(stream, size, archive, cancel)
        validate_archive(archive, cancel)
        if cancel is not None and cancel.is_set():
            raise InterruptedError("La aplicación se está cerrando. No se importó el capítulo.")
        folder.mkdir(exist_ok=True)
        if destination.exists():
            raise FileExistsError(f"Ya hay otro capítulo llamado «{destination.stem}» en la serie.")
        os.replace(archive, destination)
    write_series_cover(folder, destination)
    return {"chapter": destination.stem, "skipped": False}


COVER_NAMES = ("cover.jpg", "cover.jpeg", "cover.png", "cover.webp")
PAGE_SUFFIXES = (".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif")


def _natural(text):
    return [int(part) if part.isdigit() else part.lower() for part in re.split(r"(\d+)", text)]


def write_series_cover(folder, archive=None):
    """Give a series folder a small cover.jpg from its first page. With it, the engine's local
    source stops opening a chapter of every series on each scan (about twice as fast).
    Returns True when a cover was written; never raises."""
    try:
        if any((folder / name).exists() for name in COVER_NAMES):
            return False
        if archive is None:
            chapters = sorted((p for p in folder.glob("*.cbz")), key=lambda p: _natural(p.name))
            if not chapters:
                return False
            archive = chapters[0]
        with ZipFile(archive) as book:
            pages = sorted((info for info in book.infolist()
                            if not info.is_dir() and info.filename.lower().endswith(PAGE_SUFFIXES)
                            and info.file_size <= 32 * 1024 * 1024),
                           key=lambda info: _natural(info.filename))
            if not pages:
                return False
            data = book.read(pages[0])
        with Image.open(BytesIO(data), formats=ALLOWED_FORMATS) as image:
            if image.width * image.height > MAX_PIXELS:
                return False
            image.draft("RGB", (800, 1200))
            picture = image.convert("RGB")
        # Long webtoon strips: keep the top part, in a cover's proportion.
        if picture.height > picture.width * 2:
            picture = picture.crop((0, 0, picture.width, int(picture.width * 1.5)))
        picture.thumbnail((400, 600), Image.LANCZOS)
        partial = folder / "cover.jpg.part"
        picture.save(partial, format="JPEG", quality=82, optimize=True)
        os.replace(partial, folder / "cover.jpg")
        return True
    except (OSError, ValueError, BadZipFile, CompressionError, Image.DecompressionBombError):
        return False


def _receive(stream, size, target, cancel):
    with target.open("wb") as output:
        remaining = size
        while remaining:
            if cancel is not None and cancel.is_set():
                raise InterruptedError("La aplicación se está cerrando. No se importó el capítulo.")
            block = stream.read(min(remaining, 256 * 1024))
            if not block:
                raise ValueError("El archivo llegó incompleto. Intenta de nuevo.")
            output.write(block)
            remaining -= len(block)


def _discard(stream, size, cancel):
    remaining = size
    while remaining:
        if cancel is not None and cancel.is_set():
            raise InterruptedError("La aplicación se está cerrando.")
        block = stream.read(min(remaining, 256 * 1024))
        if not block:
            return
        remaining -= len(block)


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
                        with Image.open(content, formats=ALLOWED_FORMATS) as image:
                            if image.width * image.height > MAX_PIXELS:
                                raise ValueError(f"La imagen {index} supera el límite de 48 megapíxeles.")
                            image.verify()
                        content.seek(0)
                        with Image.open(content, formats=ALLOWED_FORMATS) as image:
                            image.load()
                except Image.DecompressionBombError as error:
                    raise ValueError(f"La imagen {index} supera el límite de 48 megapíxeles.") from error
                except (OSError, SyntaxError, EOFError, BadZipFile, CompressionError) as error:
                    raise ValueError(f"La imagen {index} del archivo está dañada o no se puede leer.") from error
    except (BadZipFile, EOFError, CompressionError) as error:
        raise ValueError("El archivo no es un CBZ o ZIP válido.") from error
