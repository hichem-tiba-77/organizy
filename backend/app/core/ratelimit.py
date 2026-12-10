"""Rate limiting (slowapi). In-memory storage: fine for one backend process.

The key is the client IP. Phase 3 note: behind the Next.js proxy every request
comes from the frontend container, so the key must then come from a trusted
X-Forwarded-For header (uvicorn --proxy-headers --forwarded-allow-ips).
"""

from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)
