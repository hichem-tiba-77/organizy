import hashlib

import pytest

from app.core.security import (
    hash_password,
    hash_token,
    new_session_token,
    verify_password,
)


def test_hash_then_verify_round_trip():
    hashed = hash_password("s3cret pass")
    assert hashed.startswith("$argon2id$")
    assert verify_password("s3cret pass", hashed) is True


def test_hashes_are_salted():
    assert hash_password("same") != hash_password("same")


@pytest.mark.parametrize(
    "stored",
    [
        None,
        "",
        "not-a-hash",
        "$argon2id$v=19$m=65536,t=3,p=4$broken",
    ],
)
def test_verify_never_raises_on_missing_or_malformed_hash(stored):
    assert verify_password("anything", stored) is False


def test_wrong_password_does_not_verify():
    assert verify_password("wrong", hash_password("right")) is False


def test_session_tokens_are_long_and_unique():
    tokens = {new_session_token() for _ in range(50)}
    assert len(tokens) == 50
    assert all(len(token) >= 40 for token in tokens)


def test_hash_token_is_sha256_hex():
    assert hash_token("abc") == hashlib.sha256(b"abc").hexdigest()
    assert len(hash_token("abc")) == 64
