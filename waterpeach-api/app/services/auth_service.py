"""Lightweight auth (register victim, login, me) and phone search for UX hints."""

import re
import secrets
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import hash_password, issue_token, verify_password
from app.core.config import get_settings
from app.core.errors import bad_request, conflict, forbidden, unauthorized
from app.models import FamilyLink, User, new_id
from app.schemas.ai import VictimAgeGroup
from app.schemas.auth import (
    AuthResponse,
    AuthUser,
    LoginRequest,
    RegisterRequest,
    UserSearchResponse,
    UserSearchResult,
)
from app.schemas.common import UserRole
from app.services.transaction_service import get_user

_PHONE_RE = re.compile(r"^0\d{9,10}$")
_INVALID_LOGIN = "Số điện thoại hoặc mật khẩu không đúng"


def classify_age_group(birth_year: int, *, now_year: int | None = None) -> VictimAgeGroup:
    """Map birth year to the corresponding AI protection tone bracket."""
    age = (now_year or datetime.now(UTC).year) - birth_year
    if age < 18:
        return VictimAgeGroup.UNDER_18
    if age <= 25:
        return VictimAgeGroup.STUDENT_18_25
    if age < 55:
        return VictimAgeGroup.ADULT_26_55
    return VictimAgeGroup.SENIOR_55_PLUS


def normalize_phone(raw: str) -> str:
    """``"+84 901.234.567"`` / ``"0901 234 567"`` -> ``"0901234567"``."""
    digits = re.sub(r"\D", "", raw or "")
    if digits.startswith("84") and len(digits) >= 11:
        digits = "0" + digits[2:]
    return digits


def is_valid_phone(phone: str) -> bool:
    return bool(_PHONE_RE.match(phone))


def to_auth_user(user: User) -> AuthUser:
    return AuthUser(
        user_id=user.id,
        name=user.name,
        role=UserRole(user.role),
        phone=user.phone,
        avatar=user.avatar,
        account_number=user.account_number,
        bank_name=user.bank_name,
    )


def _session(user: User) -> AuthResponse:
    token, expires_at = issue_token(user.id, user.role)
    return AuthResponse(
        access_token=token,
        expires_at=datetime.fromtimestamp(expires_at, tz=UTC),
        user=to_auth_user(user),
    )


async def _find_by_phone(db: AsyncSession, phone: str) -> User | None:
    return await db.scalar(select(User).where(User.phone == phone))


async def register_victim(db: AsyncSession, req: RegisterRequest) -> AuthResponse:
    if req.role == UserRole.FRAUD_OPS:
        raise bad_request(
            "INVALID_ROLE",
            "Tài khoản nhân viên Fraud Ops do tổ chức tài chính cấp nội bộ",
        )
    phone = normalize_phone(req.phone)
    if not is_valid_phone(phone):
        raise bad_request("INVALID_PHONE", "Số điện thoại không hợp lệ")
    resolved_age_group = (
        classify_age_group(req.birth_year)
        if req.birth_year is not None
        else req.age_group
    )
    existing = await _find_by_phone(db, phone)
    if existing is not None:
        if existing.password_hash is None and existing.role == req.role.value:
            existing.name = req.name.strip()
            existing.age_group = resolved_age_group.value
            existing.password_hash = hash_password(req.password)
            await db.commit()
            return _session(existing)
        raise conflict("PHONE_IN_USE", "Số điện thoại này đã có tài khoản, vui lòng đăng nhập")
    user = User(
        id=new_id("usr"),
        name=req.name.strip(),
        role=req.role.value,
        phone=phone,
        account_number="10" + "".join(secrets.choice("0123456789") for _ in range(8)),
        bank_name="MoMo",
        balance=(
            get_settings().REGISTER_STARTING_BALANCE
            if req.role == UserRole.VICTIM
            else 0
        ),
        age_group=resolved_age_group.value,
        password_hash=hash_password(req.password),
    )
    db.add(user)
    try:
        await db.commit()
    except IntegrityError as exc:  # concurrent sign-up with the same phone
        await db.rollback()
        raise conflict("PHONE_IN_USE", "Số điện thoại này đã có tài khoản") from exc
    return _session(user)


async def login(db: AsyncSession, req: LoginRequest) -> AuthResponse:
    user = await _find_by_phone(db, normalize_phone(req.phone))
    if user is None:
        raise unauthorized("INVALID_CREDENTIALS", _INVALID_LOGIN)
    if user.password_hash is None:
        raise forbidden(
            "ACCOUNT_NOT_ACTIVATED",
            "Tài khoản này được người thân thêm vào nhưng chưa đặt mật khẩu",
        )
    if not verify_password(req.password, user.password_hash):
        raise unauthorized("INVALID_CREDENTIALS", _INVALID_LOGIN)
    if req.role is not None and req.role.value != user.role:
        raise forbidden(
            "ROLE_MISMATCH", f"Tài khoản này thuộc vai trò '{user.role}', hãy chọn đúng trang"
        )
    return _session(user)


async def me(db: AsyncSession, user_id: str) -> AuthUser:
    return to_auth_user(await get_user(db, user_id))


async def search_by_phone(
    db: AsyncSession,
    raw_phone: str,
    *,
    victim_id: str | None = None,
    guardian_id: str | None = None,
) -> UserSearchResponse:
    phone = normalize_phone(raw_phone)
    if not is_valid_phone(phone):
        return UserSearchResponse(
            phone=phone,
            valid_phone=False,
            found=False,
            can_add_as_guardian=False,
            can_link_as_victim=False,
            hint="Số điện thoại chưa đúng định dạng (10–11 số, bắt đầu bằng 0)",
        )
    user = await _find_by_phone(db, phone)
    if user is None:
        hint = (
            "Số này chưa có tài khoản waterpeach. Bạn có thể chuyển sang Tạo tài khoản mới cho người thân."
            if guardian_id
            else "Số này chưa dùng waterpeach. Có thể thêm và gửi lời mời"
        )
        return UserSearchResponse(
            phone=phone,
            valid_phone=True,
            found=False,
            can_add_as_guardian=True,
            can_link_as_victim=False,
            hint=hint,
        )

    if guardian_id:
        is_victim = user.role == UserRole.VICTIM.value
        already_linked = False
        if is_victim:
            already_linked = (
                await db.scalar(
                    select(FamilyLink.id).where(
                        FamilyLink.victim_id == user.id,
                        FamilyLink.guardian_id == guardian_id,
                    )
                )
            ) is not None
        if user.id == guardian_id:
            hint = "Đây là số điện thoại của chính bạn"
        elif already_linked:
            hint = f"{user.name} đã có trong danh sách người thân hoặc đang chờ xác nhận"
        elif is_victim:
            hint = f"Tìm thấy {user.name} — có thể gửi yêu cầu liên kết bảo vệ"
        else:
            hint = f"{user.name} không phải tài khoản Người được bảo vệ"
        return UserSearchResponse(
            phone=phone,
            valid_phone=True,
            found=True,
            user=UserSearchResult(
                user_id=user.id, name=user.name, role=UserRole(user.role), avatar=user.avatar
            ),
            can_add_as_guardian=False,
            can_link_as_victim=is_victim and not already_linked and user.id != guardian_id,
            already_in_circle=already_linked,
            hint=hint,
        )

    is_guardian = user.role == UserRole.GUARDIAN.value
    in_circle = False
    if victim_id and is_guardian:
        in_circle = (
            await db.scalar(
                select(FamilyLink.id).where(
                    FamilyLink.victim_id == victim_id, FamilyLink.guardian_id == user.id
                )
            )
        ) is not None
    if user.id == victim_id:
        hint = "Đây là số điện thoại của chính bạn"
    elif in_circle:
        hint = f"{user.name} đã ở trong Vòng tròn tin cậy"
    elif is_guardian:
        hint = f"Tìm thấy {user.name}"
    else:
        hint = f"{user.name} không phải tài khoản người giám hộ"
    return UserSearchResponse(
        phone=phone,
        valid_phone=True,
        found=True,
        user=UserSearchResult(
            user_id=user.id, name=user.name, role=UserRole(user.role), avatar=user.avatar
        ),
        can_add_as_guardian=is_guardian and not in_circle and user.id != victim_id,
        can_link_as_victim=False,
        already_in_circle=in_circle,
        hint=hint,
    )
