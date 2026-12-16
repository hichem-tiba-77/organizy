"""Configuration from environment variables, with a guard for the real app."""

from __future__ import annotations

import ipaddress
import socket
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit

DEFAULT_URL = "http://localhost:3100"  # the SANDBOX (fake data)
_REAL_PORT = 3000


class ConfigError(Exception):
    """Bad or missing configuration. The message says how to fix it."""


@dataclass(frozen=True)
class Config:
    url: str
    origin: str
    password: str = field(repr=False)
    allow_real: bool = False


def _read_password(env: Mapping[str, str]) -> str:
    direct = env.get("ORGANIZY_PASSWORD", "").strip()
    if direct:
        return direct
    path = env.get("ORGANIZY_PASSWORD_FILE", "").strip()
    hint = (
        "Set ORGANIZY_PASSWORD or ORGANIZY_PASSWORD_FILE (for the sandbox: "
        "the path of .sandbox/password)."
    )
    if not path:
        raise ConfigError(f"No password configured. {hint}")
    try:
        text = Path(path).read_text(encoding="utf-8").strip()
    except OSError as exc:
        raise ConfigError(
            f"Cannot read ORGANIZY_PASSWORD_FILE ({type(exc).__name__}). {hint}"
        ) from None
    if not text:
        raise ConfigError(f"ORGANIZY_PASSWORD_FILE is empty. {hint}")
    return text


def _is_local_ip(text: str) -> bool:
    try:
        ip = ipaddress.ip_address(text.split("%", 1)[0])  # drop an IPv6 zone
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return ip.is_loopback or ip.is_unspecified


def _is_local_name(host: str) -> bool:
    """True for localhost / loopback / 0.0.0.0 in any spelling (no DNS)."""
    host = host.lower().rstrip(".")
    return host == "localhost" or host.endswith(".localhost") or _is_local_ip(host)


def _is_this_machine(host: str, port: int) -> bool:
    """True when `host` points at this computer (any spelling, any alias)."""
    if _is_local_name(host):
        return True
    try:  # a hosts-file alias or a name that resolves to 127.x
        infos = socket.getaddrinfo(host, port, proto=socket.IPPROTO_TCP)
    except (OSError, UnicodeError):
        return False
    return any(_is_local_ip(str(info[4][0])) for info in infos)


def load_config(env: Mapping[str, str]) -> Config:
    url = (env.get("ORGANIZY_URL", "").strip() or DEFAULT_URL).rstrip("/")
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ConfigError(
            f"ORGANIZY_URL must start with http:// or https:// (got {url!r})."
        )
    try:
        port = parts.port
    except ValueError:
        raise ConfigError(f"ORGANIZY_URL has an invalid port ({url!r}).") from None
    allow_real = env.get("ORGANIZY_ALLOW_REAL", "").strip() == "1"
    # DNS only for port 3000, so other URLs (and the tests) stay offline.
    is_real = port == _REAL_PORT and _is_this_machine(parts.hostname, port)
    if is_real and not allow_real:
        raise ConfigError(
            f"Refusing {url}: port 3000 is the REAL Organizy app with real data. "
            f"Use the sandbox ({DEFAULT_URL}), or set ORGANIZY_ALLOW_REAL=1 "
            "on purpose."
        )
    origin = env.get("ORGANIZY_ORIGIN", "").strip().rstrip("/")
    if not origin:
        # The backend's ALLOWED_ORIGINS list "localhost", not loopback IPs.
        netloc = parts.netloc
        if _is_local_name(parts.hostname):
            netloc = f"localhost:{port}" if port else "localhost"
        origin = f"{parts.scheme}://{netloc}"
    password = _read_password(env)
    return Config(url=url, origin=origin, password=password, allow_real=allow_real)
