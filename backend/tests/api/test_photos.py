"""Person photos: 5 MB, jpeg/png/webp, re-encoded (EXIF/GPS stripped), 512 px,
served only through a protected route with ETag caching (decision 25)."""

import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.core.config import Settings


def _image_bytes(fmt: str = "JPEG", size=(1600, 1200), exif: bool = False) -> bytes:
    image = Image.new("RGB", size, (30, 120, 200))
    buffer = io.BytesIO()
    if exif:
        data = Image.Exif()
        data[0x010F] = "FakeCam"  # Make
        data[0x8825] = {1: "N", 2: (36.0, 45.0, 0.0)}  # GPSInfo
        image.save(buffer, fmt, exif=data)
    else:
        image.save(buffer, fmt)
    return buffer.getvalue()


@pytest.fixture
def person(logged_in: TestClient) -> dict:
    return logged_in.post("/api/people", json={"full_name": "Alex Example"}).json()


def _upload(client: TestClient, person: dict, content: bytes, mime="image/jpeg"):
    return client.put(
        f"/api/people/{person['id']}/photo",
        files={"file": ("photo.jpg", content, mime)},
    )


def _stored_files(settings: Settings) -> list:
    root = settings.uploads_dir
    return [p for p in root.rglob("*") if p.is_file()] if root.exists() else []


def test_upload_strips_metadata_and_resizes(
    logged_in: TestClient, person, settings: Settings
):
    response = _upload(logged_in, person, _image_bytes(exif=True))

    assert response.status_code == 200
    assert response.json()["photo_url"].startswith(
        f"/api/people/{person['id']}/photo?v="
    )
    [stored] = _stored_files(settings)
    with Image.open(stored) as image:
        assert max(image.size) == 512
        assert image.size == (512, 384)  # aspect ratio kept
        assert not image.getexif()  # no camera or GPS data


@pytest.mark.parametrize("fmt", ["PNG", "WEBP"])
def test_png_and_webp_are_accepted(logged_in: TestClient, person, fmt):
    content = _image_bytes(fmt, size=(300, 300))
    response = _upload(logged_in, person, content, f"image/{fmt.lower()}")
    assert response.status_code == 200


def test_small_images_are_not_upscaled(logged_in: TestClient, person, settings):
    _upload(logged_in, person, _image_bytes(size=(200, 100)))
    [stored] = _stored_files(settings)
    with Image.open(stored) as image:
        assert image.size == (200, 100)


def test_gif_is_rejected(logged_in: TestClient, person):
    response = _upload(logged_in, person, _image_bytes("GIF"), "image/gif")
    assert response.status_code == 415


def test_non_image_is_rejected_even_with_an_image_mime(logged_in: TestClient, person):
    response = _upload(logged_in, person, b"%PDF-1.7 not an image", "image/jpeg")
    assert response.status_code == 415


def test_files_over_5_mb_are_rejected(logged_in: TestClient, person):
    response = _upload(logged_in, person, b"\xff\xd8" + b"0" * (5 * 1024 * 1024))
    assert response.status_code == 413


def test_get_photo_with_etag(logged_in: TestClient, person):
    _upload(logged_in, person, _image_bytes())
    url = f"/api/people/{person['id']}/photo"

    first = logged_in.get(url)
    assert first.status_code == 200
    assert first.headers["content-type"] == "image/jpeg"
    etag = first.headers["etag"]
    assert "private" in first.headers["cache-control"]

    cached = logged_in.get(url, headers={"If-None-Match": etag})
    assert cached.status_code == 304


def test_replacing_a_photo_removes_the_old_file(
    logged_in: TestClient, person, settings
):
    _upload(logged_in, person, _image_bytes())
    _upload(logged_in, person, _image_bytes(size=(800, 800)))
    assert len(_stored_files(settings)) == 1


def test_delete_photo(logged_in: TestClient, person, settings):
    _upload(logged_in, person, _image_bytes())
    url = f"/api/people/{person['id']}/photo"

    assert logged_in.delete(url).status_code == 204
    assert _stored_files(settings) == []
    assert logged_in.get(url).status_code == 404
    assert logged_in.get(f"/api/people/{person['id']}").json()["photo_url"] is None


def test_deleting_a_person_deletes_the_photo(logged_in: TestClient, person, settings):
    _upload(logged_in, person, _image_bytes())
    assert logged_in.delete(f"/api/people/{person['id']}").status_code == 204
    assert _stored_files(settings) == []


def test_photo_route_needs_a_session(client: TestClient, logged_in, person):
    _upload(logged_in, person, _image_bytes())
    logged_in.cookies.clear()
    assert client.get(f"/api/people/{person['id']}/photo").status_code == 401


def test_photo_url_changes_with_each_upload(logged_in: TestClient, person):
    """A new photo gets a new URL, so every avatar (cards, task avatars) reloads it."""
    first = _upload(logged_in, person, _image_bytes()).json()["photo_url"]
    second = _upload(logged_in, person, _image_bytes()).json()["photo_url"]

    assert first != second
    card = next(
        p for p in logged_in.get("/api/people").json() if p["id"] == person["id"]
    )
    assert card["photo_url"] == second
    assert (
        logged_in.get(second).status_code == 200
    )  # the version is ignored when serving
