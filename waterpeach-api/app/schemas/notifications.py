"""DTOs for Web Push (FCM) notification subscriptions."""

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import VNDateTime


class PushSubscribeRequest(BaseModel):
    fcm_token: str = Field(..., min_length=8, max_length=512)
    platform: Literal["web", "android", "ios"] = "web"
    device_label: str = Field(default="Trình duyệt Web", max_length=120)


class PushSubscriptionOut(BaseModel):
    subscription_id: str
    user_id: str
    fcm_token: str
    platform: str
    device_label: str
    active: bool
    last_sent_at: VNDateTime | None = None
    created_at: VNDateTime


class PushSubscriptionListResponse(BaseModel):
    subscriptions: list[PushSubscriptionOut]


class PushUnsubscribeResponse(BaseModel):
    removed: bool
    fcm_token: str
