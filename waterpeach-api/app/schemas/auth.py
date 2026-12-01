"""DTOs for lightweight auth, phone search and the guardian's protected-member list."""

from pydantic import BaseModel, Field

from app.schemas.ai import VictimAgeGroup
from app.schemas.common import UserRole, VNDateTime

PHONE_DESCRIPTION = "Số điện thoại Việt Nam; chấp nhận khoảng trắng, dấu chấm, +84"


class RegisterRequest(BaseModel):
    """Self sign-up for protected person (``victim``) or family guardian (``guardian``)."""

    name: str = Field(..., min_length=1, max_length=100, description="Tên hiển thị")
    phone: str = Field(..., min_length=9, max_length=20, description=PHONE_DESCRIPTION)
    password: str = Field(..., min_length=6, max_length=128)
    role: UserRole = Field(
        default=UserRole.VICTIM,
        description="Loại tài khoản tự đăng ký: victim hoặc guardian",
    )
    birth_year: int | None = Field(
        default=None,
        ge=1900,
        le=2025,
        description="Năm sinh; nếu truyền, hệ thống tự động phân loại nhóm tuổi",
    )
    age_group: VictimAgeGroup = Field(default=VictimAgeGroup.SENIOR_55_PLUS)


class LoginRequest(BaseModel):
    phone: str = Field(..., min_length=9, max_length=20, description=PHONE_DESCRIPTION)
    password: str = Field(..., min_length=1, max_length=128)
    role: UserRole | None = Field(
        default=None,
        description="Vai trò của trang đăng nhập; sai vai trò trả 403 ROLE_MISMATCH",
    )


class AuthUser(BaseModel):
    user_id: str
    name: str
    role: UserRole
    phone: str
    avatar: str | None = None
    account_number: str | None = None
    bank_name: str | None = None


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: VNDateTime
    user: AuthUser


class UserSearchResult(BaseModel):
    """Only what the UI needs to confirm "is this the right person?" — never balance."""

    user_id: str
    name: str
    role: UserRole
    avatar: str | None = None


class UserSearchResponse(BaseModel):
    phone: str = Field(..., description="Số điện thoại sau khi chuẩn hóa (dạng 0xxxxxxxxx)")
    valid_phone: bool
    found: bool
    user: UserSearchResult | None = None
    can_add_as_guardian: bool = Field(
        ..., description="True khi số này chưa có tài khoản hoặc là tài khoản người giám hộ"
    )
    can_link_as_victim: bool = Field(
        default=False,
        description="True khi số này là tài khoản Người được bảo vệ sẵn có và chưa liên kết với guardian_id",
    )
    already_in_circle: bool = Field(
        default=False, description="Chỉ có ý nghĩa khi truyền victim_id hoặc guardian_id"
    )
    hint: str = Field(..., description="Câu gợi ý ngắn để hiển thị dưới ô nhập")


class ProtectedMember(BaseModel):
    link_id: str
    victim_id: str
    victim_name: str
    relationship: str
    age_group: VictimAgeGroup
    avatar: str | None = None
    status: str
    pending_alerts: int = Field(..., description="Số giao dịch đang tạm giữ chờ quyết định")
    linked_at: VNDateTime


class AddProtectedMemberRequest(BaseModel):
    """Guardian creates or links a protected family member (role ``victim``)."""

    guardian_id: str = Field(..., min_length=1, max_length=32)
    victim_name: str = Field(..., min_length=1, max_length=100)
    victim_phone: str = Field(..., min_length=9, max_length=20, description=PHONE_DESCRIPTION)
    birth_year: int = Field(..., ge=1900, le=2026)
    relationship: str = Field(..., min_length=1, max_length=50)
    password: str = Field(..., min_length=6, max_length=128)


class LinkExistingProtectedMemberRequest(BaseModel):
    """Guardian links an existing ``victim`` account by phone (requires victim confirmation)."""

    guardian_id: str = Field(..., min_length=1, max_length=32)
    victim_phone: str = Field(..., min_length=9, max_length=20, description=PHONE_DESCRIPTION)
    relationship: str = Field(..., min_length=1, max_length=50)


class ProtectedMembersResponse(BaseModel):
    guardian_id: str
    guardian_name: str
    members: list[ProtectedMember]
    privacy_commitment: str = (
        "Anh/chị chỉ thấy cảnh báo cần xác minh. Số dư và giao dịch thường ngày "
        "của người thân luôn riêng tư."
    )
