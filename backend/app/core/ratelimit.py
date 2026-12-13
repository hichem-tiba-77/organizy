"""Rate limiting (slowapi). In-memory storage: fine for one backend process.

The key is the client IP as the backend sees it. In Docker every request comes
through the Next.js proxy, so that is always the frontend container: the login
limit becomes one shared bucket (5/min in total). That is on purpose. Next.js
passes a client's own X-Forwarded-For header through unchanged, so trusting it
(uvicorn --forwarded-allow-ips) would let anyone fake a new IP per attempt and
skip the limit. For a single-user app, a shared limit is the safer choice.
"""

from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)
