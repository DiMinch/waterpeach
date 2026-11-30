"""Lightweight demo auth: PBKDF2 password hashes and HMAC-signed bearer tokens.

Standard library only. A token is ``<payload>.<signature>`` where payload is base64url JSON
``{"sub": user_id, "role": role, "exp": unix_seconds}`` signed with ``AUTH_SECRET``.

Existing endpoints still take ``victim_id`` / ``guardian_id`` explicitly; only ``/auth/me`` (and
any route that adds :data:`CurrentUser`) requires a token. This keeps the demo flows unchanged.
"""

import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Annotated, Any

from fastapi import Depends, Header

from app.core.config import get_settings
from app.core.errors import unauthorized

_ALGO = "pbkdf2_sha256"
_ITERATIONS = 120_000


def hash_password(password: str, *, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, _ITERATIONS)
    return f"{_ALGO}${_ITERATIONS}${_b64(salt)}${_b64(digest)}"


def verify_password(password: str, stored: str | None) -> bool:
    if not stored:
        return False
    try:
        algo, iterations, salt, expected = stored.split("$")
        if algo != _ALGO:
            return False
        digest = hashlib.pbkdf2_hmac("sha256", password.encode(), _unb64(salt), int(iterations))
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(_b64(digest), expected)


def issue_token(user_id: str, role: str, *, now: float | None = None) -> tuple[str, int]:
    """Return ``(token, expires_at_unix)``."""
    settings = get_settings()
    expires_at = int((now or time.time()) + settings.AUTH_TOKEN_TTL_HOURS * 3600)
    payload = _b64(json.dumps({"sub": user_id, "role": role, "exp": expires_at}).encode())
    return f"{payload}.{_sign(payload)}", expires_at


def decode_token(token: str, *, now: float | None = None) -> dict[str, Any]:
    """Verify signature and expiry; raise 401 ``INVALID_TOKEN`` / ``TOKEN_EXPIRED``."""
    try:
        payload, signature = token.split(".")
        if not hmac.compare_digest(signature, _sign(payload)):
            raise ValueError("bad signature")
        claims = json.loads(_unb64(payload))
        if not isinstance(claims.get("sub"), str) or not isinstance(claims.get("exp"), int):
            raise ValueError("bad claims")
    except (ValueError, TypeError, json.JSONDecodeError) as exc:
        raise unauthorized("INVALID_TOKEN", "Invalid access token") from exc
    if claims["exp"] < (now or time.time()):
        raise unauthorized("TOKEN_EXPIRED", "Access token has expired, please log in again")
    return claims


async def require_token_claims(
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    """FastAPI dependency: ``Authorization: Bearer <token>`` -> verified claims."""
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise unauthorized("NOT_AUTHENTICATED", "Missing 'Authorization: Bearer <token>' header")
    return decode_token(token.strip())


TokenClaims = Annotated[dict[str, Any], Depends(require_token_claims)]


def _sign(payload: str) -> str:
    key = get_settings().AUTH_SECRET.encode()
    return _b64(hmac.new(key, payload.encode(), hashlib.sha256).digest())


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))
