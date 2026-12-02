from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.deps import DbSession
from app.core.auth import TokenClaims, assert_actor_matches
from app.schemas.auth import (
    AuthResponse,
    AuthUser,
    LoginRequest,
    RegisterRequest,
    UserSearchResponse,
)
from app.services import auth_service

router = APIRouter(tags=["Auth & User Search"])


@router.post("/auth/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest, db: DbSession) -> AuthResponse:
    """Self sign-up as protected person (``victim``) or guardian (``guardian``)."""
    return await auth_service.register_victim(db, payload)


@router.post("/auth/login", response_model=AuthResponse)
async def login(payload: LoginRequest, db: DbSession) -> AuthResponse:
    """Phone + password login for all 3 roles; pass ``role`` to reject the wrong login page."""
    return await auth_service.login(db, payload)


@router.get("/auth/me", response_model=AuthUser)
async def me(claims: TokenClaims, db: DbSession) -> AuthUser:
    """Current user from ``Authorization: Bearer <access_token>``."""
    return await auth_service.me(db, claims["sub"])


@router.get("/users/search", response_model=UserSearchResponse)
async def search_by_phone(
    claims: TokenClaims,
    db: DbSession,
    phone: Annotated[str, Query(min_length=1, max_length=20)],
    victim_id: Annotated[str | None, Query(max_length=32)] = None,
    guardian_id: Annotated[str | None, Query(max_length=32)] = None,
) -> UserSearchResponse:
    """UX helper: who owns this phone number? (name + role only, never balance)."""
    if victim_id is not None:
        assert_actor_matches(claims, victim_id)
    if guardian_id is not None:
        assert_actor_matches(claims, guardian_id)
    return await auth_service.search_by_phone(
        db, phone, victim_id=victim_id, guardian_id=guardian_id
    )
