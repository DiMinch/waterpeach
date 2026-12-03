from typing import Annotated

from fastapi import APIRouter, Header, Query, Request, Response, status

from app.api.deps import DbSession
from app.core.auth import TokenClaims, assert_actor_matches
from app.core.idempotency import execute_idempotent
from app.schemas.ai import TransactionStatus
from app.schemas.banking import (
    AccountLookupResponse,
    TopupRequest,
    TopupResponse,
    TransactionDetail,
    TransferRequest,
    UserProfile,
    UserTransactionsResponse,
)
from app.services import transaction_service

router = APIRouter(tags=["Mobile Banking"])


@router.get("/users/{user_id}/profile", response_model=UserProfile)
async def get_profile(user_id: str, claims: TokenClaims, db: DbSession) -> UserProfile:
    """Mobile Banking home screen of the account owner (victim only, includes balance)."""
    assert_actor_matches(claims, user_id)
    return await transaction_service.get_profile(db, user_id)


@router.get("/users/{user_id}/transactions", response_model=UserTransactionsResponse)
async def list_user_transactions(
    user_id: str,
    claims: TokenClaims,
    db: DbSession,
    limit: Annotated[int, Query(ge=1, le=50)] = 15,
    offset: Annotated[int, Query(ge=0)] = 0,
    status_filter: Annotated[TransactionStatus | None, Query(alias="status")] = None,
    q: Annotated[str | None, Query(max_length=120)] = None,
) -> UserTransactionsResponse:
    """Paginated transaction history for the account owner (victim only)."""
    assert_actor_matches(claims, user_id)
    return await transaction_service.list_user_transactions(
        db,
        user_id,
        limit=limit,
        offset=offset,
        status=status_filter,
        q=q,
    )


@router.post("/users/{user_id}/topup", response_model=TopupResponse)
async def topup_balance(
    user_id: str,
    payload: TopupRequest,
    claims: TokenClaims,
    db: DbSession,
) -> TopupResponse:
    """Top up the victim's Mobile Banking wallet balance for seamless demo flows."""
    assert_actor_matches(claims, user_id)
    return await transaction_service.topup_balance(db, user_id, payload)


@router.get("/transactions/lookup-account", response_model=AccountLookupResponse)
async def lookup_account(
    claims: TokenClaims,
    db: DbSession,
    bank: Annotated[str, Query(max_length=100)],
    account: Annotated[str, Query(min_length=4, max_length=32)],
    sender_id: Annotated[str, Query(max_length=32)],
) -> AccountLookupResponse:
    """Resolve the recipient name and check familiarity / Threat Blacklist status."""
    assert_actor_matches(claims, sender_id)
    return await transaction_service.lookup_account(
        db, sender_id=sender_id, bank=bank, account=account
    )


@router.post(
    "/transactions/transfer",
    response_model=TransactionDetail,
    status_code=status.HTTP_201_CREATED,
)
async def transfer(
    payload: TransferRequest,
    claims: TokenClaims,
    db: DbSession,
    request: Request,
    response: Response,
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> TransactionDetail:
    """Create a transfer through Risk Engine + Social Circuit Breaker."""
    assert_actor_matches(claims, payload.sender_id)
    forwarded = request.headers.get("x-forwarded-for")
    client_ip = (
        forwarded.split(",")[0].strip()
        if forwarded
        else (request.client.host if request.client else None)
    )

    async def _compute() -> tuple[int, dict[str, object]]:
        outcome = await transaction_service.create_transfer(
            db, payload, client_ip=client_ip
        )
        detail = transaction_service.to_detail(
            outcome.transaction, guardian_notified=outcome.guardian_notified
        )
        return (status.HTTP_201_CREATED, detail.model_dump(mode="json"))

    _, body, replayed = await execute_idempotent(
        "transfer", idempotency_key, payload.model_dump(mode="json"), _compute
    )
    response.headers["X-Idempotency-Replayed"] = "true" if replayed else "false"
    return TransactionDetail.model_validate(body)


@router.get("/transactions/{tx_id}", response_model=TransactionDetail)
async def get_transaction(
    tx_id: str, claims: TokenClaims, db: DbSession
) -> TransactionDetail:
    """Latest transaction state (cooling-off countdown, guardian and Fraud Ops decisions)."""
    tx = await transaction_service.get_transaction_for_actor(
        db, tx_id, actor_id=claims["sub"], actor_role=str(claims.get("role", ""))
    )
    return transaction_service.to_detail(tx)
