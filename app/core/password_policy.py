"""Password rules for every place a password is set (register, reset, change, invite).

Follows NIST SP 800-63B: a minimum length and a blocklist, no composition rules.
Raise PASSWORD_MIN_LENGTH in the environment to be stricter (default 8).
"""
from __future__ import annotations

import os

_COMMON = frozenset(
    {
        "password", "password1", "password123", "passw0rd", "12345678", "123456789", "1234567890",
        "qwertyui", "qwerty123", "qwertyuiop", "iloveyou", "admin123", "administrator", "letmein1",
        "welcome1", "welcome123", "changeme", "changeme1", "quantum2026", "quantum123", "qtelescope",
        "abcd1234", "11111111", "00000000", "abc12345",
    }
)


def min_length() -> int:
    try:
        return max(8, int(os.getenv("PASSWORD_MIN_LENGTH", "8")))
    except ValueError:
        return 8


def password_problem(password: str, username: str = "") -> str | None:
    """Return a human-readable reason the password is not acceptable, or None."""
    pw = password or ""
    if len(pw) < min_length():
        return f"Use at least {min_length()} characters."
    if len(pw) > 256:
        return "Password is too long (256 characters maximum)."
    low = pw.lower()
    if low in _COMMON:
        return "That password is too common. Choose something less guessable."
    if username and len(username) >= 3 and low == username.lower():
        return "Password must not be the same as the username."
    if len(set(pw)) < 4:
        return "Password uses too few distinct characters."
    return None
