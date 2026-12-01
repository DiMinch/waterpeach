from typing import Annotated

from fastapi import APIRouter, Depends, Header, Response, status

from app.api.deps import DbSession
from app.core.idempotency import execute_idempotent
from app.core.security import require_b2b_api_key
from app.schemas.banking import RiskEvaluateRequest, RiskEvaluateResponse
from app.services import transaction_service

router = APIRouter(
    prefix="/risk", tags=["B2B Risk API"], dependencies=[Depends(require_b2b_api_key)]
)


@router.post("/evaluate", response_model=RiskEvaluateResponse)
async def evaluate(
    payload: RiskEvaluateRequest,
    db: DbSession,
    response: Response,
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> RiskEvaluateResponse:
    """Core Banking integration: score a transfer before disbursement (header X-API-Key)."""

    async def _compute() -> tuple[int, dict[str, object]]:
        outcome = await transaction_service.create_transfer(
            db, payload, source="b2b", partner_tx_ref=payload.partner_tx_ref
        )
        detail = transaction_service.to_detail(outcome.transaction)
        result = RiskEvaluateResponse(
            tx_id=detail.tx_id,
            partner_tx_ref=payload.partner_tx_ref,
            status=detail.status,
            cooling_off_seconds=outcome.analysis.cooling_off_seconds,
            blacklist_hit=detail.blacklist_hit,
            ai_analysis=detail.ai_analysis,
            guardian_notified=outcome.guardian_notified,
        )
        return (status.HTTP_200_OK, result.model_dump(mode="json"))

    effective_key = idempotency_key if idempotency_key is not None else payload.partner_tx_ref
    _, body, replayed = await execute_idempotent(
        "b2b_evaluate", effective_key, payload.model_dump(mode="json"), _compute
    )
    response.headers["X-Idempotency-Replayed"] = "true" if replayed else "false"
    return RiskEvaluateResponse.model_validate(body)
