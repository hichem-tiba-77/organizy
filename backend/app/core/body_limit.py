"""Request size limit (B13).

Starlette's form parser spools a whole upload to a temp file before the route
runs, so the route's own 5 MB photo check comes too late to protect the disk.
This ASGI middleware refuses a body over MAX_REQUEST_BYTES with 413:
- at once when the Content-Length header says it is too big;
- while streaming, for chunked bodies with no Content-Length.
The largest legitimate request is a 5 MB photo plus multipart headers.
"""

import json

from starlette.types import ASGIApp, Message, Receive, Scope, Send

MAX_REQUEST_BYTES = 6 * 1024 * 1024

_BODY = json.dumps({"detail": "Request too large"}).encode()


async def _send_413(send: Send) -> None:
    await send(
        {
            "type": "http.response.start",
            "status": 413,
            "headers": [
                (b"content-type", b"application/json"),
                (b"content-length", str(len(_BODY)).encode()),
                (b"connection", b"close"),
            ],
        }
    )
    await send({"type": "http.response.body", "body": _BODY})


class BodySizeLimit:
    def __init__(self, app: ASGIApp, max_bytes: int = MAX_REQUEST_BYTES) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        length = dict(scope["headers"]).get(b"content-length")
        if length is not None:
            try:
                too_big = int(length) > self.max_bytes
            except ValueError:
                too_big = True  # a malformed length is not trusted
            if too_big:
                await _send_413(send)
                return

        received = 0
        started = False  # the app has begun its own response
        refused = False  # we answered 413: the app's output is dropped

        # An exception raised here would be turned into a 400 by FastAPI's form
        # parsing, so: answer 413 ourselves, then tell the app the client left.
        async def counting_receive() -> Message:
            nonlocal received, refused
            if refused:
                return {"type": "http.disconnect"}
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > self.max_bytes:
                    if not started:
                        await _send_413(send)
                    refused = True
                    return {"type": "http.disconnect"}
            return message

        async def guarded_send(message: Message) -> None:
            nonlocal started
            if refused:
                return
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        await self.app(scope, counting_receive, guarded_send)
