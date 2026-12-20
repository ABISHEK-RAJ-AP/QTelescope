from app.core.password_policy import password_problem


def test_accepts_reasonable_password():
    assert password_problem("secret12", "alice") is None
    assert password_problem("correct horse battery staple", "alice") is None


def test_rejects_short_common_and_username():
    assert "at least" in password_problem("abc123")
    assert "common" in password_problem("Password123")
    assert "username" in password_problem("operator7", "Operator7")
    assert "distinct" in password_problem("aaaaaaaa")


def test_min_length_is_configurable(monkeypatch):
    monkeypatch.setenv("PASSWORD_MIN_LENGTH", "12")
    assert "12" in password_problem("secret12")
    monkeypatch.setenv("PASSWORD_MIN_LENGTH", "2")  # never below 8
    assert password_problem("secret12") is None


def test_bound_password_raises_http_400():
    import pytest
    from fastapi import HTTPException

    from app.core.identity import bound_password

    with pytest.raises(HTTPException) as exc:
        bound_password("short")
    assert exc.value.status_code == 400
    assert bound_password("long enough pass", "alice") == "long enough pass"

