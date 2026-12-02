from typing import Annotated

from fastapi import APIRouter, Depends, Header, Query, Request, Response, status

from app.api.deps import DbSession
from app.core.config import get_settings
from app.core.idempotency import execute_idempotent
from app.core.security import require_b2b_api_key
from app.schemas.banking import (
    RiskEvaluateRequest,
    RiskEvaluateResponse,
    WebhookDeliveryListResponse,
    WebhookDeliveryOut,
    WebhookVerifyRequest,
    WebhookVerifyResponse,
)
from app.services import transaction_service, webhook_service

router = APIRouter(
    prefix="/risk", tags=["B2B Risk API"], dependencies=[Depends(require_b2b_api_key)]
)


@router.post("/evaluate", response_model=RiskEvaluateResponse)
async def evaluate(
    payload: RiskEvaluateRequest,
    db: DbSession,
    request: Request,
    response: Response,
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> RiskEvaluateResponse:
    """Core Banking integration: score a transfer before disbursement (header X-API-Key)."""
    validated_webhook_url: str | None = (
        webhook_service.validate_webhook_url(payload.webhook_url)
        if payload.webhook_url and payload.webhook_url.strip()
        else None
    )
    forwarded = request.headers.get("x-forwarded-for")
    client_ip = (
        forwarded.split(",")[0].strip()
        if forwarded
        else (request.client.host if request.client else None)
    )

    async def _compute() -> tuple[int, dict[str, object]]:
        outcome = await transaction_service.create_transfer(
            db,
            payload,
            source="b2b",
            partner_tx_ref=payload.partner_tx_ref,
            webhook_url=validated_webhook_url,
            client_ip=client_ip,
        )
        detail = transaction_service.to_detail(outcome.transaction)
        webhook_registered = bool(
            validated_webhook_url or get_settings().B2B_WEBHOOK_DEFAULT_URL.strip()
        )
        result = RiskEvaluateResponse(
            tx_id=detail.tx_id,
            partner_tx_ref=payload.partner_tx_ref,
            status=detail.status,
            cooling_off_seconds=outcome.analysis.cooling_off_seconds,
            blacklist_hit=detail.blacklist_hit,
            ai_analysis=detail.ai_analysis,
            guardian_notified=outcome.guardian_notified,
            webhook_registered=webhook_registered,
        )
        return (status.HTTP_200_OK, result.model_dump(mode="json"))

    effective_key = idempotency_key if idempotency_key is not None else payload.partner_tx_ref
    _, body, replayed = await execute_idempotent(
        "b2b_evaluate", effective_key, payload.model_dump(mode="json"), _compute
    )
    response.headers["X-Idempotency-Replayed"] = "true" if replayed else "false"
    return RiskEvaluateResponse.model_validate(body)


@router.get("/webhooks/deliveries", response_model=WebhookDeliveryListResponse)
async def list_webhook_deliveries(
    db: DbSession,
    tx_id: Annotated[str | None, Query(max_length=32)] = None,
    partner_tx_ref: Annotated[str | None, Query(max_length=64)] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> WebhookDeliveryListResponse:
    """List B2B webhook callback deliveries with attempt count and HMAC signature status."""
    deliveries = await webhook_service.list_deliveries(
        db, tx_id=tx_id, partner_tx_ref=partner_tx_ref, limit=limit
    )
    return WebhookDeliveryListResponse(deliveries=deliveries)


@router.post("/webhooks/deliveries/{delivery_id}/retry", response_model=WebhookDeliveryOut)
async def retry_webhook_delivery(delivery_id: str, db: DbSession) -> WebhookDeliveryOut:
    """Manually retry a failed or pending B2B webhook delivery."""
    return await webhook_service.retry_delivery(db, delivery_id)


@router.post("/webhooks/verify-signature", response_model=WebhookVerifyResponse)
async def verify_webhook_signature_endpoint(
    payload: WebhookVerifyRequest,
) -> WebhookVerifyResponse:
    """Partner helper endpoint to verify ``X-Waterpeach-Signature`` HMAC-SHA256 headers."""
    valid = webhook_service.verify_webhook_signature(
        payload.payload, payload.timestamp, payload.signature
    )
    return WebhookVerifyResponse(valid=valid)
