"""B13 (review 2026-12-14): a request body over the limit is refused with 413
BEFORE it is read, so a huge upload can't fill the disk or memory (the form
parser would otherwise spool the whole file before the route sees it).
"""

import uuid

from fastapi.testclient import TestClient

from app.core.body_limit import MAX_REQUEST_BYTES
from app.services.photos import MAX_BYTES

PHOTO = f"/api/people/{uuid.uuid4()}/photo"


def test_the_limit_leaves_room_for_a_full_size_photo():
    assert MAX_REQUEST_BYTES > MAX_BYTES + 64 * 1024  # multipart headers


def test_a_body_over_the_limit_is_413_from_its_content_length(client: TestClient):
    r = client.put(
        PHOTO,
        content=b"x" * (MAX_REQUEST_BYTES + 1),
        headers={"Content-Type": "application/octet-stream"},
    )
    assert r.status_code == 413
    assert r.json() == {"detail": "Request too large"}


def test_a_streamed_body_over_the_limit_is_413(logged_in: TestClient):
    # Logged in, so the body reaches the form parser (logged out, the session
    # check answers 401 without reading it at all).
    def chunks():
        # A real-looking file part whose data never ends.
        yield (
            b"--e2eboundary\r\n"
            b'Content-Disposition: form-data; name="file"; filename="a.jpg"\r\n'
            b"Content-Type: image/jpeg\r\n\r\n"
        )
        chunk = b"x" * 65536
        sent = 0
        while sent <= MAX_REQUEST_BYTES:
            sent += len(chunk)
            yield chunk

    r = logged_in.put(
        PHOTO,
        content=chunks(),  # no Content-Length: chunked transfer
        # A form body, so the multipart parser starts reading (and spooling) it.
        headers={"Content-Type": "multipart/form-data; boundary=e2eboundary"},
    )
    assert r.status_code == 413


def test_a_normal_request_is_untouched(logged_in: TestClient):
    r = logged_in.post(
        "/api/ideas",
        json={"text": "A small idea"},
        headers={"Origin": "http://localhost:3000"},
    )
    assert r.status_code == 201
