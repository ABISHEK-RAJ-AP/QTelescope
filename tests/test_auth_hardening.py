import pytest

from app.api import auth as auth_mod
from app.core import rate_limit, sessions


def test_password_hash_is_salted_and_verifies():
    a, b = auth_mod._hash_password("passw0rd!"), auth_mod._hash_password("passw0rd!")
    assert a != b and a.startswith("pbkdf2$")
    assert auth_mod._verify_password("passw0rd!", a)
    assert not auth_mod._verify_password("wrong", a)


def test_legacy_hash_still_verifies():
    legacy = auth_mod._legacy_hash_password("oldpass1")
    assert auth_mod._verify_password("oldpass1", legacy)
    assert not auth_mod._verify_password("nope", legacy)
    assert not auth_mod._verify_password("x", "")


def test_revoke_on_other_worker_applies(tmp_path, monkeypatch):
    monkeypatch.setenv("PERSIST_API_SESSIONS", "true")
    monkeypatch.setattr(sessions, "_SESSIONS_PATH", str(tmp_path / "s.json"))
    monkeypatch.setattr(sessions, "_DATA_DIR", str(tmp_path))
    monkeypatch.setattr(sessions, "_loaded_mtime", 0.0)
    sessions._SESSIONS.clear()
    tok = sessions.create_session("alice", "Operator")
    assert sessions.get_session(tok)
    # another worker revokes: it rewrites the file without the token
    import json, os, time
    (tmp_path / "s.json").write_text(json.dumps({}))
    os.utime(tmp_path / "s.json", (time.time() + 5, time.time() + 5))
    assert sessions.get_session(tok) is None


def test_rate_limit_falls_back_when_redis_errors(monkeypatch):
    monkeypatch.setattr(rate_limit, "_redis_check", lambda *a, **k: None)
    import app.core.cache as cache
    monkeypatch.setattr(cache, "_enabled", lambda: True)
    monkeypatch.setattr(cache, "get_client", lambda: object())
    rate_limit._BUCKETS.clear()

    class Req:
        client = type("C", (), {"host": "9.9.9.9"})()
        headers = {}

    for _ in range(2):
        rate_limit.check_auth_rate_limit(Req(), "t", limit=2, window_sec=60)
    with pytest.raises(Exception) as exc:
        rate_limit.check_auth_rate_limit(Req(), "t", limit=2, window_sec=60)
    assert getattr(exc.value, "status_code", None) == 429
