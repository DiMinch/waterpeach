"""DTOs for lightweight auth, phone search and the guardian's protected-member list."""

from pydantic import BaseModel, Field

from app.schemas.ai import VictimAgeGroup
from app.schemas.common import UserRole, VNDateTime

PHONE_DESCRIPTION = "Số điện thoại Việt Nam; chấp nhận khoảng trắng, dấu chấm, +84"


class RegisterRequest(BaseModel):
    """Self sign-up for the protected person (role ``victim``)."""

    name: str = Field(..., min_length=1, max_length=100, description="Tên hiển thị")
    phone: str = Field(..., min_length=9, max_length=20, description=PHONE_DESCRIPTION)
    password: str = Field(..., min_length=6, max_length=128)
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
    already_in_circle: bool = Field(
        default=False, description="Chỉ có ý nghĩa khi truyền victim_id"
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


class ProtectedMembersResponse(BaseModel):
    guardian_id: str
    guardian_name: str
    members: list[ProtectedMember]
    privacy_commitment: str = (
        "Anh/chị chỉ thấy cảnh báo cần xác minh. Số dư và giao dịch thường ngày "
        "của người thân luôn riêng tư."
    )
