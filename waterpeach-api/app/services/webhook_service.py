"""B2B Partner Webhook dispatch, HMAC-SHA256 signing, SSRF validation & retry."""

import asyncio
import hashlib
import hmac
import ipaddress
import json
import logging
import time
from typing import Any
from urllib.parse import urlsplit

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import bad_request, not_found
from app.models import Transaction, WebhookDelivery, new_id, utcnow
from app.schemas.banking import WebhookDeliveryOut
from app.schemas.common import to_vn_time

logger = logging.getLogger(__name__)
_BLOCKED_HOSTS = frozenset({"localhost", "127.0.0.1", "0.0.0.0", "::1"})


def get_webhook_signing_secret() -> str:
    """Return configured B2B webhook secret or derive a dedicated HMAC sub-key from AUTH_SECRET."""
    settings = get_settings()
    if settings.B2B_WEBHOOK_SECRET.strip():
        return settings.B2B_WEBHOOK_SECRET.strip()
    return hmac.new(
        settings.AUTH_SECRET.encode("utf-8"),
        b"waterpeach:b2b_webhook",
        hashlib.sha256,
    ).hexdigest()


def validate_webhook_url(raw_url: str) -> str:
    """Validate callback URL scheme and prevent SSRF against private/loopback networks."""
    url = raw_url.strip()
    parsed = urlsplit(url)
    settings = get_settings()

    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise bad_request("INVALID_WEBHOOK_URL", "Webhook URL phải là đường dẫn HTTP/HTTPS hợp lệ.")
    if settings.is_cloud and parsed.scheme != "https":
        raise bad_request("INVALID_WEBHOOK_URL", "Môi trường cloud yêu cầu Webhook URL sử dụng HTTPS.")

    host = parsed.hostname.lower()
    if settings.B2B_WEBHOOK_ALLOW_PRIVATE_URLS:
        return url

    if host in _BLOCKED_HOSTS or host.endswith(".local") or host.endswith(".internal"):
        raise bad_request("INVALID_WEBHOOK_URL", "Không cho phép trỏ Webhook về địa chỉ nội bộ.")
    try:
        ip_obj = ipaddress.ip_address(host)
        if (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_reserved
            or ip_obj.is_multicast
        ):
            raise bad_request("INVALID_WEBHOOK_URL", "Không cho phép trỏ Webhook về IP nội bộ.")
    except ValueError:
        pass

    return url


def sign_webhook_payload(body: str, timestamp: int, secret: str | None = None) -> str:
    """Compute ``v1=<hex>`` HMAC-SHA256 signature over ``<timestamp>.<body>``."""
    signing_secret = (secret if secret is not None else get_webhook_signing_secret()).encode("utf-8")
    signed_content = f"{timestamp}.{body}".encode()
    digest = hmac.new(signing_secret, signed_content, hashlib.sha256).hexdigest()
    return f"v1={digest}"


def verify_webhook_signature(
    body: str, timestamp: int, signature: str, secret: str | None = None
) -> bool:
    """Constant-time verification of ``X-Waterpeach-Signature``."""
    if not signature or not signature.startswith("v1="):
        return False
    expected = sign_webhook_payload(body, timestamp, secret=secret)
    return hmac.compare_digest(expected, signature.strip())


def build_webhook_payload(tx: Transaction, event: str, delivery_id: str) -> dict[str, Any]:
    return {
        "delivery_id": delivery_id,
        "event": event,
        "timestamp": to_vn_time(utcnow()),
        "tx_id": tx.id,
        "partner_tx_ref": tx.partner_tx_ref,
        "status": tx.status,
        "amount": tx.amount,
        "ai_risk_score": tx.ai_risk_score,
        "guardian_decision": tx.guardian_decision,
        "ops_decision": tx.ops_decision,
        "recipient_account": tx.recipient_account,
    }


def to_delivery_out(row: WebhookDelivery) -> WebhookDeliveryOut:
    return WebhookDeliveryOut(
        delivery_id=row.id,
        tx_id=row.tx_id,
        partner_tx_ref=row.partner_tx_ref,
        event=row.event,
        target_url=row.target_url,
        signature=row.signature,
        status=row.status,
        attempts=row.attempts,
        http_status=row.http_status,
        last_error=row.last_error,
        delivered_at=row.delivered_at,
        created_at=row.created_at,
    )


async def _attempt_send(
    delivery: WebhookDelivery,
    body_str: str,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> None:
    settings = get_settings()
    max_attempts = max(1, settings.B2B_WEBHOOK_MAX_RETRIES)
    timeout = settings.B2B_WEBHOOK_TIMEOUT_SECONDS

    async def _post_once(client: httpx.AsyncClient, headers: dict[str, str]) -> httpx.Response:
        return await client.post(delivery.target_url, content=body_str, headers=headers, timeout=timeout)

    for attempt in range(1, max_attempts + 1):
        ts = int(time.time())
        sig = sign_webhook_payload(body_str, ts)
        delivery.signature = sig
        delivery.attempts += 1
        headers = {
            "Content-Type": "application/json",
            "X-Waterpeach-Event": delivery.event,
            "X-Waterpeach-Delivery-Id": delivery.id,
            "X-Waterpeach-Timestamp": str(ts),
            "X-Waterpeach-Signature": sig,
        }
        try:
            if http_client is not None:
                resp = await _post_once(http_client, headers)
            else:
                async with httpx.AsyncClient(timeout=timeout) as client:
                    resp = await _post_once(client, headers)
            delivery.http_status = resp.status_code
            if 200 <= resp.status_code < 300:
                delivery.status = "delivered"
                delivery.last_error = None
                delivery.delivered_at = utcnow()
                return
            delivery.last_error = f"HTTP {resp.status_code}"
            if 400 <= resp.status_code < 500:
                delivery.status = "failed"
                return
        except Exception as exc:
            delivery.http_status = None
            delivery.last_error = str(exc)[:300]

        if attempt < max_attempts:
            await asyncio.sleep(0.05 * (2 ** (attempt - 1)))

    delivery.status = "failed"


async def dispatch_tx_webhook(
    db: AsyncSession,
    tx: Transaction,
    event: str,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> WebhookDelivery | None:
    """Send a signed B2B webhook callback when ``tx`` has a target URL or default B2B URL."""
    settings = get_settings()
    target_url = tx.webhook_url or (
        settings.B2B_WEBHOOK_DEFAULT_URL.strip() if tx.source == "b2b" else ""
    )
    if not target_url:
        return None

    delivery_id = new_id("whk")
    payload = build_webhook_payload(tx, event, delivery_id)
    body_str = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    delivery = WebhookDelivery(
        id=delivery_id,
        tx_id=tx.id,
        partner_tx_ref=tx.partner_tx_ref,
        event=event,
        target_url=target_url,
        payload_json=payload,
        signature="",
        status="pending",
        attempts=0,
    )
    try:
        await _attempt_send(delivery, body_str, http_client=http_client)
    except Exception as exc:
        logger.warning("Unexpected webhook dispatch error for tx=%s: %s", tx.id, exc)
        delivery.status = "failed"
        delivery.last_error = str(exc)[:300]

    db.add(delivery)
    await db.commit()
    await db.refresh(delivery)
    return delivery


async def list_deliveries(
    db: AsyncSession,
    *,
    tx_id: str | None = None,
    partner_tx_ref: str | None = None,
    limit: int = 50,
) -> list[WebhookDeliveryOut]:
    stmt = select(WebhookDelivery).order_by(WebhookDelivery.created_at.desc()).limit(limit)
    if tx_id:
        stmt = stmt.where(WebhookDelivery.tx_id == tx_id)
    if partner_tx_ref:
        stmt = stmt.where(WebhookDelivery.partner_tx_ref == partner_tx_ref)
    rows = (await db.scalars(stmt)).all()
    return [to_delivery_out(row) for row in rows]


async def retry_delivery(
    db: AsyncSession,
    delivery_id: str,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> WebhookDeliveryOut:
    row = await db.get(WebhookDelivery, delivery_id)
    if row is None:
        raise not_found("WEBHOOK_DELIVERY_NOT_FOUND", "Không tìm thấy bản ghi webhook")
    body_str = json.dumps(row.payload_json, ensure_ascii=False, separators=(",", ":"))
    await _attempt_send(row, body_str, http_client=http_client)
    await db.commit()
    await db.refresh(row)
    return to_delivery_out(row)
