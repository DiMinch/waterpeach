"""Lightweight auth, phone search and the guardian's protected-member list."""

import time

import pytest
from httpx import AsyncClient

from app.core import auth
from app.core.errors import AppError

API = "/api/v1"
MINH_PHONE, NAM_PHONE, LINH_PHONE = "0901234567", "0987001122", "0909888777"
DEMO_PASSWORD = "waterpeach-demo"


async def login(api: AsyncClient, phone: str, password: str = DEMO_PASSWORD, **extra: object):
    return await api.post(f"{API}/auth/login", json={"phone": phone, "password": password, **extra})


# ----------------------------------------------------------------------------- login & me


async def test_seed_accounts_log_in_and_me_returns_user(api: AsyncClient) -> None:
    res = await login(api, "0901 234 567", role="victim")  # spaces as typed in the login form
    assert res.status_code == 200
    body = res.json()
    assert body["token_type"] == "bearer"
    assert body["expires_at"].endswith("+07:00")
    assert body["user"] == {
        "user_id": "usr_minh_01",
        "name": "Bác Minh",
        "role": "victim",
        "phone": MINH_PHONE,
        "avatar": "/waterpeach_logo.png",
        "account_number": "1012345678",
        "bank_name": "MoMo / Vietcombank",
    }
    assert "balance" not in res.text and "password" not in res.text

    me = await api.get(
        f"{API}/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"}
    )
    assert me.status_code == 200
    assert me.json()["user_id"] == "usr_minh_01"

    for phone, role in ((NAM_PHONE, "guardian"), (LINH_PHONE, "fraud_ops")):
        assert (await login(api, phone, role=role)).json()["user"]["role"] == role


@pytest.mark.parametrize(
    ("phone", "password", "extra", "status", "code"),
    [
        (MINH_PHONE, "wrong-password", {}, 401, "INVALID_CREDENTIALS"),
        ("0911111111", DEMO_PASSWORD, {}, 401, "INVALID_CREDENTIALS"),
        (MINH_PHONE, DEMO_PASSWORD, {"role": "guardian"}, 403, "ROLE_MISMATCH"),
    ],
)
async def test_login_failures(
    api: AsyncClient, phone: str, password: str, extra: dict[str, str], status: int, code: str
) -> None:
    res = await login(api, phone, password, **extra)
    assert (res.status_code, res.json()["error_code"]) == (status, code)


async def test_invited_guardian_without_password_cannot_log_in(api: AsyncClient) -> None:
    minh_headers = {"Authorization": f"Bearer {auth.issue_token('usr_minh_01', 'victim')[0]}"}
    added = await api.post(
        f"{API}/family/members",
        json={
            "victim_id": "usr_minh_01",
            "guardian_name": "Chị Hoa",
            "guardian_phone": "0912345678",
            "relationship": "Con gái",
        },
        headers=minh_headers,
    )
    assert added.status_code == 201
    res = await login(api, "0912345678", "anything")
    assert (res.status_code, res.json()["error_code"]) == (403, "ACCOUNT_NOT_ACTIVATED")


@pytest.mark.parametrize(
    ("header", "code"),
    [
        (None, "NOT_AUTHENTICATED"),
        ("Basic abc", "NOT_AUTHENTICATED"),
        ("Bearer not-a-token", "INVALID_TOKEN"),
    ],
)
async def test_me_rejects_bad_tokens(api: AsyncClient, header: str | None, code: str) -> None:
    headers = {"Authorization": header} if header else {}
    res = await api.get(f"{API}/auth/me", headers=headers)
    assert (res.status_code, res.json()["error_code"]) == (401, code)


def test_token_tampering_and_expiry() -> None:
    token, expires_at = auth.issue_token("usr_minh_01", "victim", now=1_000_000)
    assert expires_at == 1_000_000 + 24 * 3600
    assert auth.decode_token(token, now=1_000_000)["sub"] == "usr_minh_01"

    payload, signature = token.split(".")
    forged = auth._b64(b'{"sub": "usr_linh_03", "role": "fraud_ops", "exp": 9999999999}')
    with pytest.raises(AppError, match="Invalid access token"):
        auth.decode_token(f"{forged}.{signature}")
    with pytest.raises(AppError) as expired:
        auth.decode_token(token, now=expires_at + 1)
    assert expired.value.error_code == "TOKEN_EXPIRED"
    assert auth.decode_token(auth.issue_token("u", "victim")[0], now=time.time())["role"] == "victim"


def test_password_hashing() -> None:
    stored = auth.hash_password("secret123")
    assert stored.startswith("pbkdf2_sha256$")
    assert auth.verify_password("secret123", stored)
    assert not auth.verify_password("secret124", stored)
    assert auth.hash_password("secret123") != stored  # random salt
    for broken in (None, "", "md5$1$x$y", "pbkdf2_sha256$notanint$x$y", "garbage"):
        assert not auth.verify_password("secret123", broken)


# ----------------------------------------------------------------------------- register


async def test_register_victim_then_log_in(api: AsyncClient) -> None:
    res = await api.post(
        f"{API}/auth/register",
        json={"name": "Bà Tư", "phone": "+84 933 111 222", "password": "matkhau123"},
    )
    assert res.status_code == 201
    user = res.json()["user"]
    assert (user["role"], user["phone"], user["bank_name"]) == ("victim", "0933111222", "MoMo")
    assert len(user["account_number"]) == 10
    assert res.json()["access_token"]
    u_headers = {"Authorization": f"Bearer {res.json()['access_token']}"}

    profile = (await api.get(f"{API}/users/{user['user_id']}/profile", headers=u_headers)).json()
    assert profile["balance"] == 20_000_000  # REGISTER_STARTING_BALANCE, so the demo can transfer
    assert profile["recent_transactions"] == []

    assert (await login(api, "0933111222", "matkhau123", role="victim")).status_code == 200

    dup = await api.post(
        f"{API}/auth/register",
        json={"name": "Trùng", "phone": "0933111222", "password": "matkhau123"},
    )
    assert (dup.status_code, dup.json()["error_code"]) == (409, "PHONE_IN_USE")


@pytest.mark.parametrize(
    ("payload", "status"),
    [
        ({"name": "A", "phone": "12345678901", "password": "matkhau123"}, 400),
        ({"name": "A", "phone": "0933111223", "password": "123"}, 422),
        ({"name": "", "phone": "0933111223", "password": "matkhau123"}, 422),
    ],
)
async def test_register_validation(api: AsyncClient, payload: dict[str, str], status: int) -> None:
    assert (
        await api.post(f"{API}/auth/register", json=payload)
    ).status_code == status


async def test_register_guardian_with_birth_year_and_reject_ops(api: AsyncClient) -> None:
    from app.schemas.ai import VictimAgeGroup
    from app.services.auth_service import classify_age_group

    assert classify_age_group(2012, now_year=2026) == VictimAgeGroup.UNDER_18
    assert classify_age_group(2004, now_year=2026) == VictimAgeGroup.STUDENT_18_25
    assert classify_age_group(1990, now_year=2026) == VictimAgeGroup.ADULT_26_55
    assert classify_age_group(1960, now_year=2026) == VictimAgeGroup.SENIOR_55_PLUS

    guardian_res = await api.post(
        f"{API}/auth/register",
        json={
            "name": "Anh Bảo",
            "phone": "0944 888 999",
            "password": "matkhau123",
            "role": "guardian",
            "birth_year": 1990,
        },
    )
    assert guardian_res.status_code == 201
    g_user = guardian_res.json()["user"]
    assert g_user["role"] == "guardian"
    assert (await login(api, "0944888999", "matkhau123", role="guardian")).status_code == 200

    ops_res = await api.post(
        f"{API}/auth/register",
        json={
            "name": "Ops Giả",
            "phone": "0944 888 777",
            "password": "matkhau123",
            "role": "fraud_ops",
            "birth_year": 1995,
        },
    )
    assert (ops_res.status_code, ops_res.json()["error_code"]) == (400, "INVALID_ROLE")


# ----------------------------------------------------------------------------- phone search


async def search(
    api: AsyncClient,
    phone: str,
    victim_id: str | None = None,
    *,
    headers: dict[str, str] | None = None,
) -> dict:
    params = {"phone": phone} | ({"victim_id": victim_id} if victim_id else {})
    use_headers = headers or {
        "Authorization": f"Bearer {auth.issue_token(victim_id or 'usr_minh_01', 'victim')[0]}"
    }
    res = await api.get(f"{API}/users/search", params=params, headers=use_headers)
    assert res.status_code == 200
    assert "balance" not in res.text
    return res.json()


async def test_search_by_phone_hints(api: AsyncClient) -> None:
    invalid = await search(api, "12ab")
    assert (invalid["valid_phone"], invalid["found"], invalid["can_add_as_guardian"]) == (
        False,
        False,
        False,
    )

    new = await search(api, "0912 999 888")
    assert new["phone"] == "0912999888"
    assert (new["found"], new["can_add_as_guardian"]) == (False, True)

    nam_for_minh = await search(api, NAM_PHONE, victim_id="usr_minh_01")
    assert nam_for_minh["user"]["name"] == "Anh Nam"
    assert (nam_for_minh["already_in_circle"], nam_for_minh["can_add_as_guardian"]) == (True, False)
    assert "đã ở trong" in nam_for_minh["hint"]

    nam_for_hanh = await search(api, "+84987001122", victim_id="usr_hanh_04")
    assert (nam_for_hanh["already_in_circle"], nam_for_hanh["can_add_as_guardian"]) == (False, True)

    ops = await search(api, LINH_PHONE)
    assert (ops["found"], ops["user"]["role"], ops["can_add_as_guardian"]) == (
        True,
        "fraud_ops",
        False,
    )

    myself = await search(api, MINH_PHONE, victim_id="usr_minh_01")
    assert myself["can_add_as_guardian"] is False
    assert "chính bạn" in myself["hint"]


# ----------------------------------------------------------------------------- protected members


async def test_guardian_protected_members(api: AsyncClient) -> None:
    async def members(guardian_id: str, role: str = "guardian") -> list[dict]:
        hdr = {"Authorization": f"Bearer {auth.issue_token(guardian_id, role)[0]}"}
        res = await api.get(
            f"{API}/guardian/protected-members",
            params={"guardian_id": guardian_id},
            headers=hdr,
        )
        assert res.status_code == 200
        assert "balance" not in res.text
        return res.json()["members"]

    nam = await members("usr_nam_02")
    assert [(m["victim_id"], m["relationship"], m["pending_alerts"]) for m in nam] == [
        ("usr_minh_01", "Con trai", 0)
    ]
    assert nam[0]["age_group"] == "55_plus_senior"

    await api.post(f"{API}/demo/scenario/1")  # 25tr transfer goes into cooling_off
    assert (await members("usr_nam_02"))[0]["pending_alerts"] == 1

    assert [m["victim_name"] for m in await members("usr_tuan_05")] == ["Cô Hạnh"]

    minh_hdr = {"Authorization": f"Bearer {auth.issue_token('usr_minh_01', 'victim')[0]}"}
    not_guardian = await api.get(
        f"{API}/guardian/protected-members",
        params={"guardian_id": "usr_minh_01"},
        headers=minh_hdr,
    )
    assert (not_guardian.status_code, not_guardian.json()["error_code"]) == (
        403,
        "ROLE_NOT_ALLOWED",
    )


async def test_guardian_creates_and_links_protected_member(api: AsyncClient) -> None:
    nam_hdr = {"Authorization": f"Bearer {auth.issue_token('usr_nam_02', 'guardian')[0]}"}
    created = await api.post(
        f"{API}/guardian/protected-members",
        json={
            "guardian_id": "usr_nam_02",
            "victim_name": "Bà Lan",
            "victim_phone": "0919 222 333",
            "birth_year": 1958,
            "relationship": "Con trai",
            "password": "matkhaumoi",
        },
        headers=nam_hdr,
    )
    assert created.status_code == 201
    member = created.json()
    assert member["victim_name"] == "Bà Lan"
    assert member["age_group"] == "55_plus_senior"
    assert member["relationship"] == "Con trai"
    assert member["status"] == "active"

    # Victim account created by guardian can immediately log in
    victim_login = await login(api, "0919222333", "matkhaumoi", role="victim")
    assert victim_login.status_code == 200
    assert victim_login.json()["user"]["user_id"] == member["victim_id"]

    # Listed in guardian's protected-members
    protected = (
        await api.get(
            f"{API}/guardian/protected-members",
            params={"guardian_id": "usr_nam_02"},
            headers=nam_hdr,
        )
    ).json()["members"]
    assert member["victim_id"] in [m["victim_id"] for m in protected]

    # Duplicate link returns 409 ALREADY_LINKED
    dup = await api.post(
        f"{API}/guardian/protected-members",
        json={
            "guardian_id": "usr_nam_02",
            "victim_name": "Bà Lan",
            "victim_phone": "0919222333",
            "birth_year": 1958,
            "relationship": "Con trai",
            "password": "matkhaumoi",
        },
        headers=nam_hdr,
    )
    assert (dup.status_code, dup.json()["error_code"]) == (409, "ALREADY_LINKED")
