from fastapi import HTTPException
import pytest

from app.api.users import ProfilePatch, patch_me_profile


@pytest.fixture
def two_users(monkeypatch):
    users = {
        "alice": {"username": "alice", "email": "alice@example.org", "org": "Lab"},
        "bob": {"username": "bob", "email": "bob@example.org", "org": "Lab"},
    }
    monkeypatch.setattr("app.api.users.load_all_users", lambda: users)
    monkeypatch.setattr("app.api.users.upsert_user", lambda name, rec: users.__setitem__(name, rec))
    monkeypatch.setattr("app.api.users.record_audit", lambda *a, **k: None)
    monkeypatch.setattr("app.api.users._profile", lambda name, session_role=None: users[name])
    return users


def test_rejects_invalid_email(two_users):
    with pytest.raises(HTTPException) as exc:
        patch_me_profile(ProfilePatch(email="not-an-email"), username="alice", role="Operator")
    assert exc.value.status_code == 400


def test_rejects_email_used_by_another_account(two_users):
    with pytest.raises(HTTPException) as exc:
        patch_me_profile(ProfilePatch(email="BOB@example.org"), username="alice", role="Operator")
    assert exc.value.status_code == 409


def test_accepts_own_email_and_normalises(two_users):
    out = patch_me_profile(ProfilePatch(email=" Alice@Example.org "), username="alice", role="Operator")
    assert out["email"] == "alice@example.org"


def test_length_limit():
    with pytest.raises(Exception):
        ProfilePatch(full_name="x" * 121)
