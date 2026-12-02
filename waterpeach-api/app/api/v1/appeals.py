from fastapi import APIRouter, status

from app.api.deps import DbSession
from app.schemas.ops import BlacklistAppealCreateRequest, BlacklistAppealOut
from app.services import appeal_service

router = APIRouter(prefix="/appeals", tags=["Blacklist Appeals"])


@router.post("", response_model=BlacklistAppealOut, status_code=status.HTTP_201_CREATED)
async def submit_appeal(
    payload: BlacklistAppealCreateRequest, db: DbSession
) -> BlacklistAppealOut:
    """Merchant/HKD submits an unblock appeal for an entity flagged in Threat Blacklist."""
    return await appeal_service.submit_appeal(db, payload)


@router.get("/{appeal_id}", response_model=BlacklistAppealOut)
async def get_appeal(appeal_id: str, db: DbSession) -> BlacklistAppealOut:
    """Check the current review status of a merchant appeal."""
    return await appeal_service.get_appeal(db, appeal_id)
