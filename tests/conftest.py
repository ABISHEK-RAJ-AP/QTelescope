"""Test defaults — SQLite in-memory unless DATABASE_URL is set (avoids Postgres at import)."""
from __future__ import annotations

import os
import uuid
from typing import Any

import pytest

os.environ.setdefault("DATABASE_URL", "sqlite:///:memory:")
os.environ["CACHE_ENABLED"] = "false"
os.environ.setdefault("PASSWORD_PBKDF2_ROUNDS", "1000")
os.environ["REDIS_URL"] = ""
os.environ["VALKEY_URL"] = ""


def pytest_configure() -> None:
    """TestClient requests do not always enter the app lifespan, so schema must exist first."""
    from app.core.database import engine
    from app.core.schema import apply_schema

    apply_schema(engine)


@pytest.fixture(autouse=True)
def _reset_rate_limits():
    """In-memory limiter buckets are process-wide; without this the suite hits 429 after ~120 writes."""
    from app.core.rate_limit import reset_rate_limits
    from app.core.write_rate_limit import reset_write_rate_limits

    reset_rate_limits()
    reset_write_rate_limits()
    yield


def register_via_otp(
    client: Any,
    *,
    api_prefix: str,
    username: str,
    password: str,
    email: str,
    org: str | None = None,
    **extra: Any,
) -> dict[str, Any]:
    """Complete public signup: send-otp then confirm (requires screen_otp / mock delivery)."""
    org_name = org or f"Lab_{uuid.uuid4().hex[:8]}"
    payload = {
        "username": username,
        "password": password,
        "email": email,
        "org": org_name,
        "captcha_id": "cap_test",
        "captcha_code": "ABCD",
        **extra,
    }
    send = client.post(f"{api_prefix}/auth/register/send-otp", json=payload)
    assert send.status_code == 200, send.text
    data = send.json()
    otp = data.get("screen_otp")
    assert otp, "expected screen_otp (set ENABLE_MOCK_DATA=true for tests)"
    confirm = client.post(
        f"{api_prefix}/auth/register/confirm",
        json={"otp_session_id": data["otp_session_id"], "otp_code": otp},
    )
    assert confirm.status_code == 200, confirm.text
    return confirm.json()
