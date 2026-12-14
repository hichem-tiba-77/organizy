"""Session rules: create, validate-and-slide, revoke.

The cookie holds a random token; the database only ever sees its SHA-256.
Sessions slide: every authenticated request moves expires_at to now + TTL.
All times come from the injected Clock (never datetime.now()).
"""

from datetime import timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.clock import Clock
from app.core.security import hash_token, new_session_token
from app.models import AuthSession


def create_session(
    db: Session, clock: Clock, ttl: timedelta, user_agent: str | None
) -> tuple[str, AuthSession]:
    """Store a new session and return (token for the cookie, row).
    Also deletes sessions that expired without being touched again (a lost
    phone, a cleared browser), so the table doesn't grow forever.
    """
    now = clock.now_utc()
    db.execute(delete(AuthSession).where(AuthSession.expires_at <= now))
    token = new_session_token()
    row = AuthSession(
        token_hash=hash_token(token),
        expires_at=now + ttl,
        last_seen_at=now,
        user_agent=user_agent[:500] if user_agent else None,
    )
    db.add(row)
    db.commit()
    return token, row


def touch_session(
    db: Session, clock: Clock, token: str, ttl: timedelta
) -> AuthSession | None:
    """Return the live session for this token and slide its expiry, or None.

    An expired session is deleted on sight.
    """
    row = db.scalar(
        select(AuthSession).where(AuthSession.token_hash == hash_token(token))
    )
    if row is None:
        return None
    now = clock.now_utc()
    if row.expires_at <= now:
        db.delete(row)
        db.commit()
        return None
    row.last_seen_at = now
    row.expires_at = now + ttl
    db.commit()
    return row


def delete_session(db: Session, token: str) -> None:
    db.execute(delete(AuthSession).where(AuthSession.token_hash == hash_token(token)))
    db.commit()
