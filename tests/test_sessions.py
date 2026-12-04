import os

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from app.core.sessions import create_session, get_session, require_api_auth, revoke_session
from app.core.api_auth import ApiAuthMiddleware


def test_session_create_and_revoke():
    tok = create_session("alice", "Operator", {"email": "a@x.com"})
    assert tok.startswith("qtok_")
    sess = get_session(tok)
    assert sess and sess["username"] == "alice" and sess["role"] == "Operator"
    assert revoke_session(tok)
    assert get_session(tok) is None


def test_api_auth_middleware_blocks(monkeypatch):
    monkeypatch.setenv("REQUIRE_API_AUTH", "true")
    app = FastAPI()
    app.add_middleware(ApiAuthMiddleware)

    @app.get("/api/v1/backends")
    def backends():
        return {"ok": True}

    client = TestClient(app)
    assert client.get("/api/v1/backends").status_code == 401
    tok = create_session("bob", "Admin")
    assert client.get("/api/v1/backends", headers={"Authorization": f"Bearer {tok}"}).status_code == 200


def _registration_client(monkeypatch):
    from app.api import auth as auth_mod
    from app.api.auth import router as auth_router
    from app.core.config import settings

    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("ENABLE_MOCK_DATA", "true")
    monkeypatch.setattr(auth_mod, "_consume_captcha", lambda _a, _b: None)
    app = FastAPI()
    app.include_router(auth_router, prefix=settings.API_V1_STR)
    return TestClient(app), settings


def test_register_rejects_admin_role(monkeypatch):
    import uuid

    client, settings = _registration_client(monkeypatch)
    uname = f"reg_{uuid.uuid4().hex[:8]}"
    org = f"Org_{uuid.uuid4().hex[:8]}"
    resp = client.post(
        f"{settings.API_V1_STR}/auth/register/send-otp",
        json={
            "username": uname,
            "password": "secret12",
            "email": f"{uname}@example.com",
            "org": org,
            "role": "Admin",
            "captcha_id": "cap_test",
            "captcha_code": "ABCD",
        },
    )
    assert resp.status_code == 403


def test_register_operator_success(monkeypatch):
    import uuid

    client, settings = _registration_client(monkeypatch)
    uname = f"op_{uuid.uuid4().hex[:8]}"
    org = f"Lab_{uuid.uuid4().hex[:8]}"
    from tests.conftest import register_via_otp

    body = register_via_otp(
        client,
        api_prefix=settings.API_V1_STR,
        username=uname,
        password="secret12",
        email=f"{uname}@example.com",
        full_name="Test Operator",
        org=org,
        role="Operator",
    )
    assert body["status"] == "SUCCESS"
    assert body["user"]["username"] == uname
    assert body["user"]["role"] == "OrgAdmin"


def test_register_rejects_long_and_unicode_username(monkeypatch):
    import uuid

    from app.api import auth as auth_mod
    from app.api.auth import router as auth_router
    from app.core.config import settings

    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("ENABLE_MOCK_DATA", "true")
    monkeypatch.setattr(auth_mod, "_consume_captcha", lambda _a, _b: None)
    app = FastAPI()
    app.include_router(auth_router, prefix=settings.API_V1_STR)
    client = TestClient(app)
    org = f"Val_{uuid.uuid4().hex[:8]}"
    long_name = "a" * 52
    r52 = client.post(
        f"{settings.API_V1_STR}/auth/register/send-otp",
        json={
            "username": long_name,
            "password": "secret12",
            "email": "long@example.com",
            "org": org,
            "captcha_id": "cap_test",
            "captcha_code": "ABCD",
        },
    )
    assert r52.status_code in (400, 422)
    spoof = client.post(
        f"{settings.API_V1_STR}/auth/register/send-otp",
        json={
            "username": "аdmin",  # Cyrillic а
            "password": "secret12",
            "email": "spoof@example.com",
            "org": org,
            "captcha_id": "cap_test",
            "captcha_code": "ABCD",
        },
    )
    assert spoof.status_code in (400, 422)


def test_register_ignores_self_chosen_researcher_role(monkeypatch):
    import uuid

    client, settings = _registration_client(monkeypatch)
    uname = f"rs_{uuid.uuid4().hex[:8]}"
    org = f"Lab_{uuid.uuid4().hex[:8]}"
    from tests.conftest import register_via_otp

    body = register_via_otp(
        client,
        api_prefix=settings.API_V1_STR,
        username=uname,
        password="secret12",
        email=f"{uname}@example.com",
        org=org,
        role="Researcher",
    )
    assert body["user"]["role"] == "OrgAdmin"


def test_legacy_register_endpoint_disabled(monkeypatch):
    client, settings = _registration_client(monkeypatch)
    import uuid

    uname = f"leg_{uuid.uuid4().hex[:8]}"
    resp = client.post(
        f"{settings.API_V1_STR}/auth/register",
        json={
            "username": uname,
            "password": "secret12",
            "email": f"{uname}@example.com",
            "captcha_id": "cap_test",
            "captcha_code": "ABCD",
        },
    )
    assert resp.status_code == 400
    assert "register/confirm" in resp.json()["detail"]