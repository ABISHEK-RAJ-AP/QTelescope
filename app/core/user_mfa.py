"""TOTP MFA secrets (file store; encrypt at rest in production deployments)."""
from __future__ import annotations

import logging
import base64
import hashlib
import json
import os
import secrets
import threading
import time
from typing import Any, Dict, Optional, Tuple

logger = logging.getLogger(__name__)

_LOCK = threading.Lock()
_PATH = os.path.join(os.path.dirname(__file__), "..", "..", "data", "user_mfa.json")
_PENDING: Dict[str, Dict[str, Any]] = {}


def _load() -> Dict[str, Dict[str, Any]]:
    path = os.path.abspath(_PATH)
    if not os.path.isfile(path):
        return {}
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def _save(blob: Dict[str, Dict[str, Any]]) -> None:
    path = os.path.abspath(_PATH)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(blob, fh, indent=2)
    os.replace(tmp, path)


def _store_secret(rec: Dict[str, Any], secret: str) -> None:
    from app.core import secret_box

    rec.pop("secret", None)
    if secret_box.mfa_encrypt_at_rest():
        rec[secret_box.mfa_secret_field()] = secret_box.seal_plaintext(secret)
    else:
        rec["secret"] = secret


def _secret_from_rec(rec: Dict[str, Any]) -> Optional[str]:
    from app.core import secret_box

    enc_key = secret_box.mfa_secret_field()
    if rec.get(enc_key):
        try:
            return secret_box.open_ciphertext(str(rec[enc_key]))
        except Exception:
            logger.error("MFA secret decryption failed", exc_info=True)
            return None
    plain = rec.get("secret")
    return str(plain) if plain else None


def _migrate_plaintext_secrets(blob: Dict[str, Dict[str, Any]]) -> bool:
    from app.core import secret_box

    if not secret_box.mfa_encrypt_at_rest():
        return False
    changed = False
    for username, rec in list(blob.items()):
        if not isinstance(rec, dict):
            continue
        if rec.get("secret") and not rec.get(secret_box.mfa_secret_field()):
            secret = rec.pop("secret")
            rec[secret_box.mfa_secret_field()] = secret_box.seal_plaintext(secret)
            blob[username] = rec
            changed = True
    return changed


def _load_persisted() -> Dict[str, Dict[str, Any]]:
    blob = _load()
    if _migrate_plaintext_secrets(blob):
        _save(blob)
    return blob


def _totp_code(secret_b32: str, for_time: Optional[int] = None, digits: int = 6) -> str:
    import hmac
    import struct as struct_mod

    key = base64.b32decode(secret_b32.upper().replace(" ", ""), casefold=True)
    counter = int((for_time or time.time()) // 30)
    msg = struct_mod.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code = struct_mod.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(code % (10**digits)).zfill(digits)


def totp_match_counter(secret_b32: str, code: str, window: int = 1) -> Optional[int]:
    import hmac

    code = (code or "").strip().replace(" ", "")
    if not code.isdigit() or len(code) not in (6, 8):
        return None
    padded = code.zfill(6)[:6]
    now = int(time.time())
    for w in range(-window, window + 1):
        t = now + w * 30
        expected = _totp_code(secret_b32, for_time=t)
        if hmac.compare_digest(expected, padded):
            return int(t // 30)
    return None


def verify_totp(secret_b32: str, code: str, window: int = 1) -> bool:
    return totp_match_counter(secret_b32, code, window=window) is not None


def mfa_status(username: str) -> Dict[str, Any]:
    rec = _load_persisted().get(username) or {}
    return {
        "enabled": bool(rec.get("enabled")),
        "enrolled_at": rec.get("enrolled_at"),
        "has_backup_codes": bool(rec.get("backup_hashes")),
    }


def start_enroll(username: str, issuer: str = "Q-TeleScope") -> Tuple[str, str, str]:
    secret = base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")
    otpauth = f"otpauth://totp/{issuer}:{username}?secret={secret}&issuer={issuer}&digits=6&period=30"
    with _LOCK:
        _PENDING[username] = {"secret": secret, "expires": time.time() + 600}
    return secret, otpauth, secret


def confirm_enroll(username: str, code: str) -> Tuple[bool, Optional[list]]:
    with _LOCK:
        pending = _PENDING.pop(username, None)
    if not pending or pending.get("expires", 0) < time.time():
        return False, None
    secret = pending["secret"]
    if not verify_totp(secret, code):
        return False, None
    backups = [secrets.token_hex(4) for _ in range(8)]
    backup_hashes = [hashlib.sha256(c.encode()).hexdigest() for c in backups]
    with _LOCK:
        all_m = _load_persisted()
        row: Dict[str, Any] = {
            "enabled": True,
            "enrolled_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "backup_hashes": backup_hashes,
        }
        _store_secret(row, secret)
        all_m[username] = row
        _save(all_m)
    return True, backups


def verify_login_code(username: str, code: str) -> bool:
    """TOTP or one-time backup code for login step-up."""
    code = (code or "").strip().replace(" ", "")
    if not code:
        return False
    with _LOCK:
        all_m = _load_persisted()
        rec = all_m.get(username)
        if not rec or not rec.get("enabled"):
            return False
        secret = _secret_from_rec(rec)
        matched = totp_match_counter(secret, code) if secret else None
        if matched is not None:
            last = rec.get("last_totp_counter")
            if last is not None and int(last) == int(matched):
                return False
            rec["last_totp_counter"] = int(matched)
            all_m[username] = rec
            _save(all_m)
            return True
        if len(code) >= 6:
            import hmac

            h = hashlib.sha256(code.encode()).hexdigest()
            hashes = list(rec.get("backup_hashes") or [])
            hit = None
            for stored in hashes:
                if hmac.compare_digest(str(stored), h):
                    hit = stored
                    break
            if hit is not None:
                hashes.remove(hit)
                rec["backup_hashes"] = hashes
                all_m[username] = rec
                _save(all_m)
                return True
    return False


def disable_mfa(username: str, code: str) -> bool:
    with _LOCK:
        all_m = _load_persisted()
        rec = all_m.get(username)
        if not rec or not rec.get("enabled"):
            return True
        secret = _secret_from_rec(rec)
        if not secret or not verify_totp(secret, code):
            return False
        all_m.pop(username, None)
        _save(all_m)
    return True
