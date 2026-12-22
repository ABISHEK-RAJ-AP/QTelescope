import pytest
from fastapi import HTTPException

from app.api import role_requests as rr


@pytest.fixture(autouse=True)
def store(tmp_path, monkeypatch):
    monkeypatch.setattr(rr, "_STORE", tmp_path / "r.json")
    monkeypatch.setattr(rr, "_may_see", lambda *a: True)


def _ask(role="OpsEngineer", who="asha"):
    return rr.create_request(rr.RoleRequestIn(role=role, reason="On-call rota from Monday"), username=who, role="Viewer")


def _status(fn):
    with pytest.raises(HTTPException) as e:
        fn()
    return e.value.status_code


def test_admin_roles_cannot_be_requested():
    assert _status(lambda: _ask("PlatformAdmin")) == 400


def test_one_pending_request_per_person():
    _ask()
    assert _status(lambda: _ask("Auditor")) == 409


def test_only_role_assigners_decide_and_never_their_own():
    row = _ask()
    ok = rr.Decision(approve=False, comment="Not needed")
    assert _status(lambda: rr.decide(row["id"], ok, username="ravi", role="Viewer")) == 403
    assert _status(lambda: rr.decide(row["id"], ok, username="asha", role="SecurityAdmin")) == 403
    assert rr.decide(row["id"], ok, username="ravi", role="SecurityAdmin")["state"] == "refused"


def test_refusing_needs_a_reason():
    row = _ask()
    assert _status(lambda: rr.decide(row["id"], rr.Decision(approve=False), username="ravi", role="SecurityAdmin")) == 400
