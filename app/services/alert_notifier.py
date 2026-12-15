"""Deliver new alerts to operator-configured channels (webhook, Slack, email).

Channels live in a JSON file (``ALERT_NOTIFY_PATH``, default ``data/alert_notifications.json``).
Each channel filters by minimum severity, backend, alert type and quiet hours.
Webhook hosts must be allow-listed (``ALERT_WEBHOOK_ALLOWED_HOSTS``) or loopback.
"""
from __future__ import annotations

import json
import logging
import os
import re
import threading
import urllib.error
import urllib.request
import uuid
from email.message import EmailMessage
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional
from urllib.parse import urlparse

from app.core.timeutil import utcnow

logger = logging.getLogger(__name__)

SEVERITY_RANK = {"INFO": 0, "WARNING": 1, "CRITICAL": 2}
CHANNEL_TYPES = ("webhook", "slack", "email")
MAX_LINES_PER_MESSAGE = 20
_LOCK = threading.Lock()
_LOOPBACK = {"localhost", "127.0.0.1", "::1"}
_HHMM = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _path() -> Path:
    raw = os.getenv("ALERT_NOTIFY_PATH")
    return Path(raw) if raw else Path(__file__).resolve().parents[2] / "data" / "alert_notifications.json"


def _allowed_suffixes() -> List[str]:
    raw = os.getenv("ALERT_WEBHOOK_ALLOWED_HOSTS", "hooks.slack.com,webhook.office.com")
    return [h.strip().lower() for h in raw.split(",") if h.strip()]


def webhook_url_problem(url: str) -> Optional[str]:
    """None when the URL may be used, else a human reason."""
    parsed = urlparse(url or "")
    host = (parsed.hostname or "").lower()
    if parsed.scheme not in ("http", "https") or not host:
        return "Webhook URL must be a full http(s) URL."
    if host in _LOOPBACK:
        return None
    if parsed.scheme != "https":
        return "Webhook URL must use https (http is allowed only for localhost)."
    if not any(host == s or host.endswith("." + s.lstrip(".")) for s in _allowed_suffixes()):
        return f"Host '{host}' is not allow-listed. Add it to ALERT_WEBHOOK_ALLOWED_HOSTS."
    return None


def validate_channel(raw: Dict[str, Any]) -> Dict[str, Any]:
    """Return a clean channel dict or raise ValueError with a user-facing message."""
    ctype = str(raw.get("type") or "").lower()
    if ctype not in CHANNEL_TYPES:
        raise ValueError(f"type must be one of {', '.join(CHANNEL_TYPES)}.")
    target = str(raw.get("target") or "").strip()
    if ctype == "email":
        if not _EMAIL.match(target):
            raise ValueError("target must be a valid email address.")
    else:
        problem = webhook_url_problem(target)
        if problem:
            raise ValueError(problem)
    sev = str(raw.get("min_severity") or "WARNING").upper()
    if sev not in SEVERITY_RANK:
        raise ValueError("min_severity must be INFO, WARNING or CRITICAL.")
    quiet = raw.get("quiet_hours")
    if quiet:
        start, end = str(quiet.get("start") or ""), str(quiet.get("end") or "")
        if not (_HHMM.match(start) and _HHMM.match(end)) or start == end:
            raise ValueError("quiet_hours needs different start and end times in HH:MM.")
        offset = int(quiet.get("utc_offset_minutes") or 0)
        if not -840 <= offset <= 840:
            raise ValueError("quiet_hours.utc_offset_minutes must be between -840 and 840.")
        quiet = {"start": start, "end": end, "utc_offset_minutes": offset, "critical_bypasses": bool(quiet.get("critical_bypasses", True))}
    else:
        quiet = None

    def _strs(key: str) -> List[str]:
        vals = raw.get(key) or []
        if not isinstance(vals, list):
            raise ValueError(f"{key} must be a list.")
        return sorted({str(v).strip() for v in vals if str(v).strip()})

    return {
        "id": str(raw.get("id") or f"nch_{uuid.uuid4().hex[:10]}"),
        "name": str(raw.get("name") or ctype).strip()[:80] or ctype,
        "type": ctype,
        "target": target,
        "min_severity": sev,
        "backends": _strs("backends"),
        "alert_types": [t.upper() for t in _strs("alert_types")],
        "quiet_hours": quiet,
        "enabled": bool(raw.get("enabled", True)),
    }


def load_channels() -> List[Dict[str, Any]]:
    p = _path()
    if not p.is_file():
        return []
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        return [c for c in data.get("channels", []) if isinstance(c, dict)]
    except (OSError, ValueError):
        logger.warning("Could not read alert notification channels from %s", p, exc_info=True)
        return []


def save_channels(channels: List[Dict[str, Any]]) -> None:
    p = _path()
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)  # webhook URLs carry secrets
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        json.dump({"channels": channels}, fh, indent=2)
    os.replace(tmp, p)


def upsert_channel(raw: Dict[str, Any]) -> Dict[str, Any]:
    ch = validate_channel(raw)
    with _LOCK:
        rest = [c for c in load_channels() if c.get("id") != ch["id"]]
        save_channels(rest + [ch])
    return ch


def delete_channel(channel_id: str) -> bool:
    with _LOCK:
        chans = load_channels()
        kept = [c for c in chans if c.get("id") != channel_id]
        if len(kept) == len(chans):
            return False
        save_channels(kept)
    return True


def mask_target(channel: Dict[str, Any]) -> str:
    t = str(channel.get("target") or "")
    if channel.get("type") == "email":
        return t
    parsed = urlparse(t)
    return f"{parsed.scheme}://{parsed.hostname}/…" if parsed.hostname else "…"


def in_quiet_hours(quiet: Optional[Dict[str, Any]], now_utc) -> bool:
    if not quiet:
        return False
    from datetime import timedelta

    local = now_utc + timedelta(minutes=int(quiet.get("utc_offset_minutes") or 0))
    cur = local.hour * 60 + local.minute
    sh, sm = map(int, quiet["start"].split(":"))
    eh, em = map(int, quiet["end"].split(":"))
    start, end = sh * 60 + sm, eh * 60 + em
    return start <= cur < end if start < end else (cur >= start or cur < end)  # window may wrap midnight


def _backend_of(alert: Any) -> str:
    from app.alerts.alert_engine import AlertEngine

    return AlertEngine._alert_backend_id(alert)


def select_alerts(channel: Dict[str, Any], alerts: Iterable[Any], now_utc) -> List[Any]:
    if not channel.get("enabled", True):
        return []
    floor = SEVERITY_RANK.get(str(channel.get("min_severity") or "WARNING").upper(), 1)
    quiet = channel.get("quiet_hours")
    muted = in_quiet_hours(quiet, now_utc)
    bypass = bool(quiet and quiet.get("critical_bypasses", True))
    out = []
    for a in alerts:
        sev = str(a.severity or "").upper()
        rank = SEVERITY_RANK.get(sev, 0)
        if rank < floor:
            continue
        if muted and not (bypass and sev == "CRITICAL"):
            continue
        if channel.get("backends") and _backend_of(a) not in channel["backends"]:
            continue
        if channel.get("alert_types") and str(a.alert_type or "").upper() not in channel["alert_types"]:
            continue
        out.append(a)
    return out


def format_lines(alerts: List[Any]) -> List[str]:
    lines = []
    for a in alerts[:MAX_LINES_PER_MESSAGE]:
        lines.append(f"[{a.severity}] {_backend_of(a)} · {a.alert_type}: {a.message}")
    if len(alerts) > MAX_LINES_PER_MESSAGE:
        lines.append(f"…and {len(alerts) - MAX_LINES_PER_MESSAGE} more alert(s).")
    return lines


def _post_json(url: str, body: Dict[str, Any], timeout: float = 8.0) -> Dict[str, Any]:
    problem = webhook_url_problem(url)
    if problem:
        return {"ok": False, "error": problem}
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json", "User-Agent": "Q-TeleScope-Alerts/1"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return {"ok": 200 <= resp.status < 300, "status": resp.status}
    except urllib.error.HTTPError as exc:
        return {"ok": False, "error": f"HTTP {exc.code}", "status": exc.code}
    except Exception as exc:
        return {"ok": False, "error": type(exc).__name__}


def _send_email(to_addr: str, subject: str, lines: List[str]) -> Dict[str, Any]:
    from app.core.config import settings
    from app.core.mail_delivery import _send_smtp_message

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.SMTP_FROM.strip()
    msg["To"] = to_addr
    msg.set_content("\n".join(lines))
    ok, err = _send_smtp_message(msg)
    return {"ok": ok, **({"error": err} if err else {})}


def send_to_channel(channel: Dict[str, Any], lines: List[str], *, title: str) -> Dict[str, Any]:
    if channel["type"] == "email":
        return _send_email(channel["target"], title, lines)
    if channel["type"] == "slack":
        return _post_json(channel["target"], {"text": "*" + title + "*\n" + "\n".join(lines)})
    return _post_json(channel["target"], {"title": title, "lines": lines, "sent_at": utcnow().isoformat()})


def dispatch_alerts(alerts: List[Any], *, now_utc=None) -> List[Dict[str, Any]]:
    """Send new alerts to every matching channel. Never raises: a failed channel must not break collection."""
    results: List[Dict[str, Any]] = []
    try:
        now_utc = now_utc or utcnow()
        for ch in load_channels():
            chosen: List[Any] = []
            try:
                chosen = select_alerts(ch, alerts, now_utc)
                if not chosen:
                    continue
                res = send_to_channel(ch, format_lines(chosen), title=f"Q-TeleScope: {len(chosen)} new alert(s)")
            except Exception as exc:  # one broken channel must not block the others
                logger.warning("Alert channel %s crashed", ch.get("id"), exc_info=True)
                res = {"ok": False, "error": type(exc).__name__}
            if not res.get("ok"):
                logger.warning("Alert channel %s (%s) failed: %s", ch.get("id"), ch.get("type"), res.get("error"))
            results.append({"channel_id": ch.get("id"), "alerts": len(chosen), **res})
    except Exception:
        logger.exception("Alert dispatch failed")
    return results


def dispatch_async(alerts: List[Any]) -> None:
    """Fire-and-forget so slow webhooks never delay a collection cycle. Alert fields are read before the thread starts."""
    if not alerts or not load_channels():
        return
    snapshot = []
    for a in alerts:
        try:
            snapshot.append(type("A", (), {"severity": a.severity, "alert_type": a.alert_type, "message": a.message,
                                           "resource_type": a.resource_type, "resource_id": a.resource_id})())
        except Exception:  # alert removed by dedupe in the same cycle
            continue
    if not snapshot:
        return
    threading.Thread(target=dispatch_alerts, args=(snapshot,), daemon=True, name="alert-notify").start()
