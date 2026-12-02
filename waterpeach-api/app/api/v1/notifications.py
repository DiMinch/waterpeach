from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.deps import DbSession
from app.core.auth import TokenClaims
from app.schemas.notifications import (
    PushSubscribeRequest,
    PushSubscriptionListResponse,
    PushSubscriptionOut,
    PushUnsubscribeResponse,
)
from app.services import push_service

router = APIRouter(prefix="/notifications/push", tags=["Web Push (FCM)"])


@router.post("/subscribe", response_model=PushSubscriptionOut, status_code=status.HTTP_201_CREATED)
async def subscribe_push(
    payload: PushSubscribeRequest, claims: TokenClaims, db: DbSession
) -> PushSubscriptionOut:
    """Register or refresh an FCM Web Push token for the authenticated user."""
    return await push_service.subscribe(
        db,
        user_id=str(claims["sub"]),
        fcm_token=payload.fcm_token,
        platform=payload.platform,
        device_label=payload.device_label,
    )


@router.delete("/subscribe", response_model=PushUnsubscribeResponse)
async def unsubscribe_push(
    claims: TokenClaims,
    db: DbSession,
    fcm_token: Annotated[str, Query(min_length=8, max_length=512)],
) -> PushUnsubscribeResponse:
    """Remove an FCM Web Push token belonging to the authenticated user."""
    removed = await push_service.unsubscribe(db, user_id=str(claims["sub"]), fcm_token=fcm_token)
    return PushUnsubscribeResponse(removed=removed, fcm_token=fcm_token)


@router.get("/subscriptions", response_model=PushSubscriptionListResponse)
async def list_push_subscriptions(
    claims: TokenClaims, db: DbSession
) -> PushSubscriptionListResponse:
    """List active Web Push subscriptions for the authenticated user."""
    subs = await push_service.list_subscriptions(db, str(claims["sub"]))
    return PushSubscriptionListResponse(subscriptions=subs)
