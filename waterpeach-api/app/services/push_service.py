"""Web Push (FCM HTTP v1) out-of-band alerting for Guardian Hub."""

import logging
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models import FamilyLink, PushSubscription, Transaction, new_id, utcnow
from app.schemas.notifications import PushSubscriptionOut

logger = logging.getLogger(__name__)


def to_subscription_out(row: PushSubscription) -> PushSubscriptionOut:
    return PushSubscriptionOut(
        subscription_id=row.id,
        user_id=row.user_id,
        fcm_token=row.fcm_token,
        platform=row.platform,
        device_label=row.device_label,
        active=row.active,
        last_sent_at=row.last_sent_at,
        created_at=row.created_at,
    )


async def subscribe(
    db: AsyncSession,
    *,
    user_id: str,
    fcm_token: str,
    platform: str = "web",
    device_label: str = "Trình duyệt Web",
) -> PushSubscriptionOut:
    clean_token = fcm_token.strip()
    existing = await db.scalar(
        select(PushSubscription).where(PushSubscription.fcm_token == clean_token)
    )
    if existing is not None:
        existing.user_id = user_id
        existing.platform = platform
        existing.device_label = device_label.strip() or existing.device_label
        existing.active = True
        row = existing
    else:
        row = PushSubscription(
            id=new_id("psh"),
            user_id=user_id,
            fcm_token=clean_token,
            platform=platform,
            device_label=device_label.strip(),
            active=True,
        )
        db.add(row)
    await db.commit()
    await db.refresh(row)
    return to_subscription_out(row)


async def unsubscribe(db: AsyncSession, *, user_id: str, fcm_token: str) -> bool:
    row = await db.scalar(
        select(PushSubscription).where(
            PushSubscription.user_id == user_id,
            PushSubscription.fcm_token == fcm_token.strip(),
        )
    )
    if row is None:
        return False
    await db.delete(row)
    await db.commit()
    return True


async def list_subscriptions(db: AsyncSession, user_id: str) -> list[PushSubscriptionOut]:
    rows = (
        await db.scalars(
            select(PushSubscription)
            .where(PushSubscription.user_id == user_id, PushSubscription.active.is_(True))
            .order_by(PushSubscription.created_at.desc())
        )
    ).all()
    return [to_subscription_out(r) for r in rows]


def build_fcm_message(
    *,
    fcm_token: str,
    tx: Transaction,
    risk_level: str,
) -> dict[str, Any]:
    """Build Privacy-First FCM v1 payload (strictly no victim balance)."""
    amount_formatted = f"{tx.amount:,}".replace(",", ".") + " đ"
    return {
        "message": {
            "token": fcm_token,
            "notification": {
                "title": f"Cảnh báo Cầu dao xã hội · {tx.sender.name}",
                "body": (
                    f"Giao dịch {amount_formatted} tới {tx.recipient_name} "
                    f"đang tạm giữ để bạn xác minh."
                ),
            },
            "data": {
                "event": "TX_COOLING_OFF_TRIGGERED",
                "tx_id": tx.id,
                "victim_id": tx.sender_id,
                "victim_name": tx.sender.name,
                "recipient_name": tx.recipient_name,
                "amount": str(tx.amount),
                "risk_level": risk_level,
                "click_action": "/guardian",
            },
            "webpush": {
                "fcm_options": {"link": "/guardian"},
                "headers": {"Urgency": "high"},
            },
        }
    }


async def send_cooling_off_push(
    db: AsyncSession,
    tx: Transaction,
    links: list[FamilyLink],
    *,
    http_client: httpx.AsyncClient | None = None,
) -> list[dict[str, Any]]:
    """Dispatch out-of-band FCM Web Push notifications to all active guardians of ``tx``."""
    guardian_ids = [link.guardian_id for link in links]
    if not guardian_ids:
        return []

    subs = (
        await db.scalars(
            select(PushSubscription).where(
                PushSubscription.user_id.in_(guardian_ids),
                PushSubscription.active.is_(True),
            )
        )
    ).all()
    if not subs:
        return []

    settings = get_settings()
    endpoint = settings.FCM_ENDPOINT_OVERRIDE.strip()
    if not endpoint and settings.FCM_PROJECT_ID.strip() and settings.FCM_ACCESS_TOKEN.strip():
        endpoint = (
            f"https://fcm.googleapis.com/v1/projects/{settings.FCM_PROJECT_ID.strip()}/messages:send"
        )

    risk_level = str((tx.ai_analysis_json or {}).get("risk_level", "HIGH"))
    results: list[dict[str, Any]] = []

    for sub in subs:
        payload = build_fcm_message(fcm_token=sub.fcm_token, tx=tx, risk_level=risk_level)
        if not endpoint:
            sub.last_sent_at = utcnow()
            results.append(
                {
                    "subscription_id": sub.id,
                    "guardian_id": sub.user_id,
                    "status": "simulated_local",
                }
            )
            continue

        headers = {"Content-Type": "application/json"}
        if settings.FCM_ACCESS_TOKEN.strip():
            headers["Authorization"] = f"Bearer {settings.FCM_ACCESS_TOKEN.strip()}"
        try:
            if http_client is not None:
                resp = await http_client.post(
                    endpoint, json=payload, headers=headers, timeout=settings.FCM_TIMEOUT_SECONDS
                )
            else:
                async with httpx.AsyncClient(timeout=settings.FCM_TIMEOUT_SECONDS) as client:
                    resp = await client.post(endpoint, json=payload, headers=headers)

            if 200 <= resp.status_code < 300:
                sub.last_sent_at = utcnow()
                results.append(
                    {
                        "subscription_id": sub.id,
                        "guardian_id": sub.user_id,
                        "status": "sent",
                        "http_status": resp.status_code,
                    }
                )
            else:
                body_text = resp.text
                if resp.status_code == 404 or "UNREGISTERED" in body_text:
                    sub.active = False
                results.append(
                    {
                        "subscription_id": sub.id,
                        "guardian_id": sub.user_id,
                        "status": "failed",
                        "http_status": resp.status_code,
                    }
                )
        except Exception as exc:
            logger.warning("FCM push failed for sub=%s: %s", sub.id, exc)
            results.append(
                {
                    "subscription_id": sub.id,
                    "guardian_id": sub.user_id,
                    "status": "failed",
                    "error": str(exc)[:200],
                }
            )

    await db.commit()
    return results
