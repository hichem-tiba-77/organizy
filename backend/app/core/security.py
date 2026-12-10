"""Password hashing (argon2id) and session-token helpers."""

import hashlib
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

_hasher = PasswordHasher()  # argon2id with the library's current recommended cost


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, stored_hash: str | None) -> bool:
    """True only for a correct password. A missing, malformed or mismatched hash
    is simply False: login must never crash or reveal which case happened.
    """
    if not stored_hash:
        return False
    try:
        return _hasher.verify(stored_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def new_session_token() -> str:
    """256 bits of randomness, URL-safe (43 characters)."""
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """What the database stores instead of the token. SHA-256 (not argon2) is right
    here: the token is already high-entropy random, so it can't be brute-forced.
    """
    return hashlib.sha256(token.encode()).hexdigest()
