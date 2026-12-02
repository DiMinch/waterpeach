"""Zero-Friction demo: seed data (Bác Minh, Anh Nam, Chị Linh), reset and 3 sample scenarios."""

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.client import get_gemini_client
from app.ai.velocity_tracker import get_velocity_tracker
from app.core.errors import not_found
from app.core.idempotency import clear_idempotency_cache_async
from app.core.rate_limit import reset_rate_limits_async
from app.models import (
    BlacklistAppeal,
    PrivacyAuditLog,
    PushSubscription,
    Transaction,
    User,
    WebhookDelivery,
)
from app.schemas.banking import TransferRequest
from app.schemas.ops import DemoResetResponse, DemoScenarioResponse
from app.services import blacklist_service, scam_check_service, seed_loader, transaction_service
from app.services.realtime import EventType, get_event_bus

VICTIM_ID = "usr_minh_01"
GUARDIAN_ID = "usr_nam_02"
OPS_ID = "usr_linh_03"

SCENARIO_3_TEXT = (
    "[GHN] Don hang cua ban bi giu tai kho do sai dia chi. Vui long truy cap "
    "http://thue-xacminh-vn.xyz de cap nhat va thanh toan phi luu kho 25.000d trong vong 2 gio, "
    "neu khong don hang se bi huy va phat theo quy dinh cua Cuc Thue. Lien he 0987654321 "
    "hoac chuyen khoan STK 190388889999 Techcombank."
)


async def reset(db: AsyncSession) -> DemoResetResponse:
    """Wipe every demo table and reload ``app/seed_data/demo_seed.json``."""
    seed = seed_loader.build_seed_rows()
    for model in (WebhookDelivery, PrivacyAuditLog, PushSubscription, BlacklistAppeal):
        await db.execute(delete(model))
    for _, model in reversed(seed_loader.TABLES):
        await db.execute(delete(model))
    for name, _ in seed_loader.TABLES:  # flush per table so foreign keys resolve in order
        db.add_all(seed.rows[name])
        await db.flush()
    await db.commit()
    await blacklist_service.clear_cache()
    await get_velocity_tracker().clear_async()
    await get_gemini_client().reset_state_async()
    await reset_rate_limits_async()
    await clear_idempotency_cache_async()

    users = int(await db.scalar(select(func.count()).select_from(User)) or 0)
    txs = int(await db.scalar(select(func.count()).select_from(Transaction)) or 0)
    get_event_bus().publish(EventType.DEMO_DATA_RESET, {"users": users, "transactions": txs})
    return DemoResetResponse(reset=True, users=users, transactions=txs)


async def seed_if_empty(db: AsyncSession) -> bool:
    if await db.get(User, VICTIM_ID) is not None:
        return False
    await reset(db)
    return True


async def run_scenario(db: AsyncSession, scenario_id: int) -> DemoScenarioResponse:
    if scenario_id == 1:
        outcome = await transaction_service.create_transfer(
            db,
            TransferRequest(
                sender_id=VICTIM_ID,
                recipient_name="NGUYEN VAN A",
                recipient_account="190388889999",
                recipient_bank="Techcombank",
                amount=25_000_000,
                transfer_note="Nop tien tam giu xac minh ho so",
                in_active_call=True,
                is_copy_pasted_account=True,
            ),
        )
        return DemoScenarioResponse(
            scenario_id=1,
            title="Lừa đảo mạo danh Công an",
            next_step="Anh Nam bấm Chặn (flag_scam), Chị Linh xác nhận lừa đảo và đưa STK vào Blacklist.",
            transaction=transaction_service.to_detail(
                outcome.transaction, guardian_notified=outcome.guardian_notified
            ),
        )
    if scenario_id == 2:
        outcome = await transaction_service.create_transfer(
            db,
            TransferRequest(
                sender_id=VICTIM_ID,
                recipient_name="CUA HANG XE MAY HONDA PHAT TIEN",
                recipient_account="0071000123456",
                recipient_bank="Agribank",
                amount=18_000_000,
                transfer_note="Thanh toan mua xe may Vision",
            ),
        )
        return DemoScenarioResponse(
            scenario_id=2,
            title="Giao dịch hợp lệ — giảm cảnh báo giả",
            next_step="Anh Nam bấm An toàn (approve_safe): giải ngân ngay, Fraud Ops tự đóng case.",
            transaction=transaction_service.to_detail(
                outcome.transaction, guardian_notified=outcome.guardian_notified
            ),
        )
    if scenario_id == 3:
        report = await scam_check_service.analyze(
            db,
            submitted_by=VICTIM_ID,
            raw_text=SCENARIO_3_TEXT,
            file_bytes=None,
            share_to_family=True,
        )
        return DemoScenarioResponse(
            scenario_id=3,
            title="Quét tin nhắn lừa đảo shipper/thuế",
            next_step="Xem Bảng tin an toàn gia đình và Threat Blacklist của Chị Linh.",
            scam_report=report,
        )
    raise not_found("SCENARIO_NOT_FOUND", "Scenario must be 1, 2 or 3")
