"""Person photos (decision 25): at most 5 MB, JPEG/PNG/WebP only, decoded and
re-encoded with Pillow. Re-encoding drops all metadata (EXIF, GPS: a privacy
point) and the result is at most 512 px on its longest side, saved as JPEG.

The file type is decided by decoding the bytes, never by the upload's name or
Content-Type header.
"""

import hashlib
import io
import uuid
import warnings

from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy.orm import Session

from app.core.storage import Storage
from app.services.errors import (
    NotFoundError,
    PayloadTooLargeError,
    UnsupportedMediaError,
)
from app.services.people import get_person

MAX_BYTES = 5 * 1024 * 1024
MAX_SIDE = 512
MAX_PIXELS = 40_000_000  # refuse decompression bombs early
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
UNSUPPORTED = "Photos must be JPEG, PNG or WebP images"


def process(data: bytes) -> bytes:
    if len(data) > MAX_BYTES:
        raise PayloadTooLargeError("Photos are limited to 5 MB")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            image = Image.open(io.BytesIO(data))
            if image.format not in ALLOWED_FORMATS:
                raise UnsupportedMediaError(UNSUPPORTED)
            if image.width * image.height > MAX_PIXELS:
                raise UnsupportedMediaError("Image is too large")
            image.load()
    except (
        UnidentifiedImageError,
        OSError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ) as exc:
        raise UnsupportedMediaError(UNSUPPORTED) from exc

    image = ImageOps.exif_transpose(image)  # apply the camera rotation first
    if image.mode in ("RGBA", "LA") or (
        image.mode == "P" and "transparency" in image.info
    ):
        background = Image.new("RGB", image.size, (255, 255, 255))
        background.paste(image.convert("RGBA"), mask=image.convert("RGBA").split()[-1])
        image = background
    else:
        image = image.convert("RGB")
    image.thumbnail((MAX_SIDE, MAX_SIDE))  # keeps aspect ratio, never upscales

    out = io.BytesIO()
    image.save(out, "JPEG", quality=85, optimize=True)  # no exif= -> none written
    return out.getvalue()


def set_photo(db: Session, storage: Storage, person_id, data: bytes):
    person = get_person(db, person_id)
    processed = process(data)
    key = f"people/{person_id}/{uuid.uuid4().hex}.jpg"
    storage.save(key, processed)
    old_key = person.photo_key
    person.photo_key = key
    db.commit()
    if old_key:
        storage.delete(old_key)
    return get_person(db, person_id)


def photo_key(db: Session, storage: Storage, person_id) -> str:
    person = get_person(db, person_id)
    if not person.photo_key or not storage.exists(person.photo_key):
        raise NotFoundError("Person has no photo")
    return person.photo_key


def etag(key: str) -> str:
    # Every upload gets a new random key, so the key identifies the content.
    return '"' + hashlib.sha256(key.encode()).hexdigest()[:32] + '"'


def delete_photo(db: Session, storage: Storage, person_id) -> None:
    person = get_person(db, person_id)
    if not person.photo_key:
        raise NotFoundError("Person has no photo")
    old_key = person.photo_key
    person.photo_key = None
    db.commit()
    storage.delete(old_key)
