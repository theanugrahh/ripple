"""Minimal local auth: pbkdf2 + httpOnly session cookie + SQLite."""
from __future__ import annotations

import hashlib
import secrets
import uuid

from fastapi import Request, Response

import os

from app import db as dbm

COOKIE = "ripple_session"
SESSION_TTL_SECONDS = 60 * 60 * 24 * 14

TEST_EMAIL = "test@ripple.local"


def hash_password(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 600_000).hex()


def _public_user(u: dbm.UserRow) -> dict:
    return {"id": u.id, "email": u.email, "name": u.name, "company": u.company, "role": u.role, "created_at": u.created_at}


def create_user(session, email: str, password: str, name: str, company: str, role: str) -> dbm.UserRow:
    salt = secrets.token_hex(16)
    u = dbm.UserRow(
        id=uuid.uuid4().hex, email=email.lower(), name=name, company=company, role=role,
        password_hash=hash_password(password, salt), salt=salt, accepted_at=_now(),
    )
    session.add(u)
    session.commit()
    session.refresh(u)
    return u


def _now() -> str:
    import datetime as dt
    return dt.datetime.now(dt.UTC).isoformat()


def _exp() -> str:
    import datetime as dt
    return (dt.datetime.now(dt.UTC) + dt.timedelta(seconds=SESSION_TTL_SECONDS)).isoformat()


def _secure_cookie() -> bool:
    value = os.environ.get("RIPPLE_SECURE_COOKIE")
    production = os.environ.get("RIPPLE_ENV", "production").strip().lower() != "development"
    if production:
        return True
    if value is None:
        return False
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _samesite() -> str:
    value = os.environ.get("RIPPLE_COOKIE_SAMESITE", "lax").strip().lower()
    return value if value in {"lax", "strict", "none"} else "lax"


def start_session(session, response: Response, user: dbm.UserRow) -> None:
    token = secrets.token_urlsafe(32)
    import hashlib as _h
    samesite = _samesite()
    session.add(dbm.SessionRow(token=_h.sha256(token.encode()).hexdigest(), user_id=user.id, expires_at=_exp()))
    session.commit()
    response.set_cookie(
        COOKIE, token, httponly=True, samesite=samesite,
        max_age=SESSION_TTL_SECONDS, secure=_secure_cookie() or samesite == "none",
    )


def current_user(session, request: Request) -> dbm.UserRow | None:
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    import hashlib as _h
    s = session.get(dbm.SessionRow, _h.sha256(token.encode()).hexdigest())
    if not s:
        return None
    import datetime as dt
    try:
        exp = dt.datetime.fromisoformat(s.expires_at)
    except ValueError:
        return None
    if exp < dt.datetime.now(dt.UTC):
        return None
    return session.get(dbm.UserRow, s.user_id)


def public_user(u: dbm.UserRow) -> dict:
    return _public_user(u)
