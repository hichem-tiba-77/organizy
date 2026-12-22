"""One JSON line per request: when, which route, status, how long, request id.

The id also goes back in the X-Request-ID header, so an error seen in the
browser can be found in the logs (`docker compose logs backend | grep <id>`).
Privacy: only the path is logged. Never the query (it holds searched names),
never a body.
"""

import json
import logging
import re
import time
import traceback
import uuid
from datetime import UTC, datetime

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

logger = logging.getLogger("organizy.request")
# Probed every few seconds: logged only when they fail.
QUIET = {"/health", "/ready"}


def without_values(text: str) -> str:
    """Postgres adds a DETAIL line with the row's own values (names, phones)."""
    return re.sub(r"(?m)^DETAIL:.*$", "DETAIL: (hidden)", text)


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        line = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": without_values(record.getMessage()),
            **getattr(record, "fields", {}),
        }
        if record.exc_info:
            line["error"] = without_values(self.formatException(record.exc_info))
        return json.dumps(line, ensure_ascii=False)


def log_as_json() -> None:
    """Every log line of the process as JSON on stderr (main.py, once)."""
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter())
    logging.basicConfig(level=logging.INFO, handlers=[handler], force=True)
    # uvicorn sets up its own handlers: send its messages through ours. Its
    # access log would repeat ours, with the query in it.
    for name in ("uvicorn", "uvicorn.error"):
        logging.getLogger(name).handlers.clear()
        logging.getLogger(name).propagate = True
    logging.getLogger("uvicorn.access").disabled = True


class RequestLog:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request_id = uuid.uuid4().hex[:12]
        began = time.perf_counter()
        started = False
        status = 500  # what the server answers when the app raises
        error: str | None = None

        async def tagged_send(message: Message) -> None:
            nonlocal status, started
            if message["type"] == "http.response.start":
                started = True
                status = message["status"]
                headers = [*message.get("headers", [])]
                headers.append((b"x-request-id", request_id.encode()))
                message = {**message, "headers": headers}
            await send(message)

        try:
            await self.app(scope, receive, tagged_send)
        except Exception:
            # Answered here, not by Starlette further out: its 500 would have no
            # request id, and a crash is when the id is needed.
            error = without_values(traceback.format_exc())
            if started:
                raise  # half an answer is already out: let the server cut it
            crash = JSONResponse({"detail": "Internal Server Error"}, 500)
            await crash(scope, receive, tagged_send)
        finally:
            if status >= 400 or error or scope["path"] not in QUIET:
                fields = {
                    "request_id": request_id,
                    "method": scope["method"],
                    "path": scope["path"],
                    "status": status,
                    "ms": round((time.perf_counter() - began) * 1000, 1),
                    **({"error": error} if error else {}),
                }
                level = logging.ERROR if status >= 500 else logging.INFO
                logger.log(level, "request", extra={"fields": fields})
