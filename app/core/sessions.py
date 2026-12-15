"""Server-side API sessions (in-memory + optional file persist)."""
from __future__ import annotations

import json
import logging
import os
import secrets
import threading
import time
import uuid
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)

_LOCK = threading.Lock()
_SESSIONS: Dict[str, Dict[str, Any]] = {}
SESSION_TTL_SECONDS = int(os.getenv("SESSION_TTL_SECONDS", str(24 * 3600)))
MAX_SESSIONS_PER_USER = max(1, int(os.getenv("MAX_SESSIONS_PER_USER", "2")))
SESSION_SLIDE_ON_ACCESS = os.getenv("SESSION_SLIDE_ON_ACCESS", "true").lower() in (
    "1",
    "true",
    "yes",
    "on",
)
SESSION_SLIDE_INTERVAL_SECONDS = max(60, int(os.getenv("SESSION_SLIDE_INTERVAL_SECONDS", "300")))
_DATA_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "data")
_SESSIONS_PATH = os.path.join(_DATA_DIR, "api_sessions.json")


def _now() -> float:
    return time.time()


def _persist_enabled() -> bool:
    return os.getenv("PERSIST_API_SESSIONS", "false").lower() in ("1", "true", "yes")


_loaded_mtime: float = 0.0


def _load_file() -> None:
    """Mirror the shared file into memory. The file is the truth, so revokes made by another worker apply here."""
    global _loaded_mtime
    if not _persist_enabled() or not os.path.isfile(_SESSIONS_PATH):
        return
    try:
        mtime = os.path.getmtime(_SESSIONS_PATH)
        if mtime == _loaded_mtime:
            return
        with open(_SESSIONS_PATH, "r", encoding="utf-8") as fh:
            blob = json.load(fh)
        if isinstance(blob, dict):
            _SESSIONS.clear()
            _SESSIONS.update(blob)
            _loaded_mtime = mtime
    except (OSError, json.JSONDecodeError):
        logger.warning("Could not read persisted sessions file", exc_info=True)


def _save_file() -> None:
    if not _persist_enabled():
        return
    os.makedirs(_DATA_DIR, exist_ok=True)
    global _loaded_mtime
    tmp = _SESSIONS_PATH + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)  # bearer tokens: owner-only
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump(_SESSIONS, fh)
    os.replace(tmp, _SESSIONS_PATH)
    _loaded_mtime = os.path.getmtime(_SESSIONS_PATH)


def _purge_expired() -> None:
    now = _now()
    dead = [t for t, s in _SESSIONS.items() if float(s.get("expires_at", 0)) < now]
    for t in dead:
        _SESSIONS.pop(t, None)


def _enforce_session_cap(username: str, keep_token: Optional[str] = None) -> None:
    """Drop oldest sessions when a user exceeds MAX_SESSIONS_PER_USER (always keeps keep_token)."""
    while True:
        active = sorted(
            [
                (tok, rec)
                for tok, rec in _SESSIONS.items()
                if rec.get("username") == username
            ],
            key=lambda pair: float(pair[1].get("created_at") or 0),
        )
        if len(active) <= MAX_SESSIONS_PER_USER:
            return
        for tok, _rec in active:
            if tok == keep_token:
                continue
            _SESSIONS.pop(tok, None)
            break
        else:
            return


def create_session(username: str, role: str, extra: Optional[Dict[str, Any]] = None) -> str:
    token = f"qtok_{secrets.token_urlsafe(32)}"
    record = {
        "session_id": uuid.uuid4().hex,
        "username": username,
        "role": role,
        "created_at": _now(),
        "expires_at": _now() + SESSION_TTL_SECONDS,
    }
    if extra:
        record.update({k: v for k, v in extra.items() if k not in record})
    with _LOCK:
        _load_file()
        _purge_expired()
        _SESSIONS[token] = record
        _enforce_session_cap(username, keep_token=token)
        _save_file()
    return token


def _maybe_slide_session(token: str, rec: Dict[str, Any]) -> Dict[str, Any]:
    """Extend TTL on activity so active tabs are not dropped while the user is working."""
    if not SESSION_SLIDE_ON_ACCESS:
        return rec
    now = _now()
    last_slide = float(rec.get("last_slid_at") or rec.get("created_at") or 0)
    if now - last_slide < SESSION_SLIDE_INTERVAL_SECONDS:
        return rec
    rec = dict(rec)
    rec["expires_at"] = now + SESSION_TTL_SECONDS
    rec["last_slid_at"] = now
    _SESSIONS[token] = rec
    _save_file()
    return rec


def get_session(token: str) -> Optional[Dict[str, Any]]:
    if not token or not token.startswith("qtok_"):
        return None
    with _LOCK:
        _load_file()
        _purge_expired()
        rec = _SESSIONS.get(token)
        if not rec:
            return None
        if float(rec.get("expires_at", 0)) < _now():
            _SESSIONS.pop(token, None)
            _save_file()
            return None
        rec = _maybe_slide_session(token, rec)
        return dict(rec)


def revoke_session(token: str) -> bool:
    with _LOCK:
        if token in _SESSIONS:
            _SESSIONS.pop(token, None)
            _save_file()
            return True
    return False


def list_user_sessions(username: str, current_token: Optional[str] = None) -> list:
    with _LOCK:
        _load_file()
        _purge_expired()
        out = []
        for tok, rec in _SESSIONS.items():
            if rec.get("username") != username:
                continue
            out.append({
                "session_id": rec.get("session_id") or tok[-12:],
                "created_at": rec.get("created_at"),
                "expires_at": rec.get("expires_at"),
                "role": rec.get("role"),
                "current": tok == current_token,
            })
        out.sort(key=lambda r: float(r.get("created_at") or 0), reverse=True)
        return out


def revoke_session_for_user(username: str, session_id: str, current_token: Optional[str] = None) -> bool:
    with _LOCK:
        _load_file()
        for tok, rec in list(_SESSIONS.items()):
            if rec.get("username") != username:
                continue
            sid = rec.get("session_id") or tok
            if sid != session_id and tok != session_id:
                continue
            if tok == current_token:
                return False
            _SESSIONS.pop(tok, None)
            _save_file()
            return True
    return False


def revoke_all_sessions_for_user(username: str) -> int:
    n = 0
    with _LOCK:
        _load_file()
        for tok, rec in list(_SESSIONS.items()):
            if rec.get("username") != username:
                continue
            _SESSIONS.pop(tok, None)
            n += 1
        if n:
            _save_file()
    return n


def revoke_other_sessions(username: str, current_token: str) -> int:
    n = 0
    with _LOCK:
        _load_file()
        for tok, rec in list(_SESSIONS.items()):
            if rec.get("username") != username or tok == current_token:
                continue
            _SESSIONS.pop(tok, None)
            n += 1
        if n:
            _save_file()
    return n


def require_api_auth() -> bool:
    from app.core.env_profile import env_flag_prod_default_true

    return env_flag_prod_default_true("REQUIRE_API_AUTH")
