"""Bearer token authentication, role-based access control & anti-IDOR guards.

A token is ``<payload>.<signature>`` where payload is base64url JSON
``{"sub": user_id, "role": role, "exp": unix_seconds}`` signed with ``AUTH_SECRET``.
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
from app.core.errors import forbidden, unauthorized
from app.schemas.common import UserRole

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


def extract_bearer_token(authorization: str | None) -> str | None:
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        return None
    return token.strip()


async def require_token_claims(
    authorization: str | None = Header(default=None),
) -> dict[str, Any]:
    """FastAPI dependency: ``Authorization: Bearer <token>`` -> verified claims."""
    token = extract_bearer_token(authorization)
    if not token:
        raise unauthorized("NOT_AUTHENTICATED", "Missing 'Authorization: Bearer <token>' header")
    return decode_token(token)


TokenClaims = Annotated[dict[str, Any], Depends(require_token_claims)]


def assert_roles(claims: dict[str, Any], *roles: UserRole) -> None:
    """Require the authenticated token role to be in ``roles``."""
    allowed = {r.value for r in roles}
    if claims.get("role") not in allowed:
        raise forbidden("ROLE_NOT_ALLOWED", "Vai trò tài khoản không được phép thực hiện thao tác này")


def assert_actor_matches(
    claims: dict[str, Any],
    actor_id: str,
    *,
    allow_roles: tuple[UserRole, ...] = (),
) -> None:
    """Prevent IDOR by ensuring token ``sub`` matches ``actor_id`` (unless role in ``allow_roles``)."""
    if allow_roles and claims.get("role") in {r.value for r in allow_roles}:
        return
    if claims.get("sub") != actor_id:
        raise forbidden(
            "FORBIDDEN_ACTOR_MISMATCH",
            "Bạn không có quyền thao tác thay tài khoản khác",
        )


async def require_fraud_ops(claims: TokenClaims) -> dict[str, Any]:
    assert_roles(claims, UserRole.FRAUD_OPS)
    return claims


FraudOpsClaims = Annotated[dict[str, Any], Depends(require_fraud_ops)]


async def require_token_or_b2b_key(
    authorization: str | None = Header(default=None),
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
) -> dict[str, Any]:
    """Allow either a valid Bearer token or a valid B2B ``X-API-Key``."""
    expected = get_settings().B2B_API_KEY
    if x_api_key is not None:
        if expected and secrets.compare_digest(x_api_key, expected):
            return {"sub": "b2b_partner", "role": "b2b"}
        raise unauthorized("INVALID_API_KEY", "Invalid X-API-Key")
    token = extract_bearer_token(authorization)
    if not token:
        raise unauthorized(
            "NOT_AUTHENTICATED",
            "Missing 'Authorization: Bearer <token>' or 'X-API-Key' header",
        )
    return decode_token(token)


def decode_stream_claims(
    token: str | None, requested_role: UserRole | None
) -> tuple[dict[str, Any], UserRole | None]:
    """Validate token for WebSocket/SSE and return ``(claims, effective_role)``."""
    if not token or not token.strip():
        raise unauthorized("NOT_AUTHENTICATED", "Missing realtime authentication token")
    claims = decode_token(token.strip())
    token_role_raw = claims.get("role")
    try:
        token_role = UserRole(str(token_role_raw))
    except ValueError as exc:
        raise unauthorized("INVALID_TOKEN", "Invalid role in access token") from exc

    if requested_role is None:
        return (claims, None if token_role == UserRole.FRAUD_OPS else token_role)
    if requested_role != token_role:
        raise forbidden("ROLE_MISMATCH", "Realtime stream role does not match your account role")
    return (claims, requested_role)


def _sign(payload: str) -> str:
    key = get_settings().AUTH_SECRET.encode()
    return _b64(hmac.new(key, payload.encode(), hashlib.sha256).digest())


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))
