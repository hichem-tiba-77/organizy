"""Social profiles (decision 33): store the bare handle, whatever was pasted.

"@sam.example", "instagram.com/sam.example" and
"https://www.instagram.com/sam.example/?hl=en" all store "sam.example", so the
app can build the right link from it. A Facebook numeric profile keeps
"profile.php?id=<n>". A website keeps its full URL, with https:// added when
missing. A link to something that is not a person's profile (an Instagram
post, a LinkedIn company page) is refused rather than stored wrong.
"""

import re
from urllib.parse import parse_qs, urlsplit

SOCIAL_KINDS = ("instagram", "linkedin", "facebook", "tiktok", "telegram")
NAMES = {
    "instagram": "Instagram",
    "linkedin": "LinkedIn",
    "facebook": "Facebook",
    "tiktok": "TikTok",
    "telegram": "Telegram",
}

# Host per kind, and the path prefix before the handle (LinkedIn: /in/<slug>).
_HOSTS = {
    "instagram": ("instagram.com", ""),
    "linkedin": ("linkedin.com", "in/"),
    "facebook": ("facebook.com", ""),
    "tiktok": ("tiktok.com", "@"),
    "telegram": ("t.me", ""),
}
# First path segments that are a post, a reel, a page... never a profile.
_NOT_PROFILES = {
    "instagram": {"p", "reel", "reels", "stories", "explore", "tv"},
    "facebook": {"groups", "events", "pages", "watch", "photo", "share"},
    "tiktok": {"video", "tag", "music"},
}
_HANDLE = re.compile(r"^[A-Za-z0-9._\-]{1,100}$")
_FB_NUMERIC = re.compile(r"^profile\.php\?id=\d{1,30}$")
_SCHEME = re.compile(r"^https?://", re.IGNORECASE)
_SITE = re.compile(r"^[^\s/]+\.[^\s/]{2,}(/\S*)?$")


def _bad(kind: str) -> ValueError:
    return ValueError(f"Not a {NAMES[kind]} profile")


def _from_link(kind: str, value: str) -> str:
    """The handle inside a pasted profile link; the value itself if no link."""
    host, prefix = _HOSTS[kind]
    parts = urlsplit(value if _SCHEME.match(value) else f"https://{value}")
    netloc = parts.netloc.lower().removeprefix("www.").removeprefix("m.")
    if netloc != host:
        return value
    path = parts.path.strip("/")
    if kind == "facebook" and path == "profile.php":
        ids = parse_qs(parts.query).get("id")
        if not ids:
            raise _bad(kind)
        return f"profile.php?id={ids[0]}"
    if prefix:
        if not path.startswith(prefix):
            raise _bad(kind)  # e.g. linkedin.com/company/...
        path = path[len(prefix) :]
    first = path.split("/")[0]
    if first.lower() in _NOT_PROFILES.get(kind, set()):
        raise _bad(kind)
    return first


def normalize_profile(kind: str, value: str) -> str:
    """The value to store for this contact kind, or ValueError if unusable.
    Idempotent: normalizing a stored value gives it back unchanged."""
    value = value.strip()
    if kind == "website":
        if not _SITE.match(_SCHEME.sub("", value)):
            raise ValueError("Not a website address")
        return value if _SCHEME.match(value) else f"https://{value}"
    if kind not in SOCIAL_KINDS:
        return value
    handle = _from_link(kind, value).strip().removeprefix("@").rstrip("/")
    if kind == "facebook" and _FB_NUMERIC.match(handle):
        return handle
    if not _HANDLE.match(handle):
        raise _bad(kind)
    return handle
