import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.core import registration_policy
from app.core.self_registration import resolve_org_owner_registration_role
from app.core.sessions import create_session
from app.core.user_store import upsert_user
from app.main import app


def test_user_cannot_move_into_another_tenant():
    upsert_user("tenant_probe", {"username": "tenant_probe", "password_hash": "", "org": "Alpha Lab", "role": "Operator"})
    with TestClient(app) as c:
        h = {"Authorization": f"Bearer {create_session('tenant_probe', 'Operator', {'org': 'Alpha Lab'})}"}
        assert c.patch("/api/v1/users/me", json={"org": "Beta Lab"}, headers=h).status_code == 403
        ok = c.patch("/api/v1/users/me", json={"org": "Alpha Lab", "full_name": "P"}, headers=h)
        assert ok.status_code == 200 and ok.json()["org"] == "Alpha Lab"


def test_registration_cannot_reuse_a_tenant_by_respelling(monkeypatch):
    monkeypatch.setattr(registration_policy, "registered_organisation_names", lambda: ["Acme Inc."])
    for org, status in (("acme-inc", 409), ("!!!", 422)):
        with pytest.raises(HTTPException) as err:
            resolve_org_owner_registration_role(org=org)
        assert err.value.status_code == status
