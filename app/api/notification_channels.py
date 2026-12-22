from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.core.audit_log import record_audit
from app.core.rbac import get_current_username, require_admin
from app.services import alert_notifier as notifier

router = APIRouter(prefix="/notification-channels", tags=["Alerts & Events"])


class QuietHours(BaseModel):
    start: str = Field(description="HH:MM")
    end: str = Field(description="HH:MM")
    utc_offset_minutes: int = 0
    critical_bypasses: bool = True


class ChannelBody(BaseModel):
    name: str = Field('', max_length=256)
    type: str = Field(..., max_length=256)
    target: str = Field(..., max_length=2048)
    min_severity: str = Field('WARNING', max_length=256)
    backends: List[str] = []
    alert_types: List[str] = []
    quiet_hours: Optional[QuietHours] = None
    enabled: bool = True


def _public(ch: Dict[str, Any]) -> Dict[str, Any]:
    out = {k: v for k, v in ch.items() if k != "target"}
    out["target_masked"] = notifier.mask_target(ch)
    return out


def _clean(body: ChannelBody, channel_id: Optional[str] = None) -> Dict[str, Any]:
    raw = body.model_dump()
    if channel_id:
        raw["id"] = channel_id
    try:
        return notifier.validate_channel(raw)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("")
def list_channels(_: str = Depends(require_admin)):
    return {
        "channels": [_public(c) for c in notifier.load_channels()],
        "allowed_webhook_hosts": notifier._allowed_suffixes(),
        "severities": list(notifier.SEVERITY_RANK),
        "types": list(notifier.CHANNEL_TYPES),
    }


@router.post("", status_code=201)
def create_channel(body: ChannelBody, actor: str = Depends(get_current_username), _: str = Depends(require_admin)):
    ch = notifier.upsert_channel(_clean(body))
    record_audit("alert_channel.create", actor=actor, resource_type="alert_channel", resource_id=ch["id"])
    return _public(ch)


@router.put("/{channel_id}")
def update_channel(channel_id: str, body: ChannelBody, actor: str = Depends(get_current_username), _: str = Depends(require_admin)):
    if not any(c.get("id") == channel_id for c in notifier.load_channels()):
        raise HTTPException(status_code=404, detail="Channel not found")
    ch = notifier.upsert_channel(_clean(body, channel_id))
    record_audit("alert_channel.update", actor=actor, resource_type="alert_channel", resource_id=channel_id)
    return _public(ch)


@router.delete("/{channel_id}")
def delete_channel(channel_id: str, actor: str = Depends(get_current_username), _: str = Depends(require_admin)):
    if not notifier.delete_channel(channel_id):
        raise HTTPException(status_code=404, detail="Channel not found")
    record_audit("alert_channel.delete", actor=actor, resource_type="alert_channel", resource_id=channel_id)
    return {"status": "deleted"}


@router.post("/{channel_id}/test")
def test_channel(channel_id: str, _: str = Depends(require_admin)):
    ch = next((c for c in notifier.load_channels() if c.get("id") == channel_id), None)
    if not ch:
        raise HTTPException(status_code=404, detail="Channel not found")
    res = notifier.send_to_channel(ch, ["Test message from Q-TeleScope. No action needed."], title="Q-TeleScope: test notification")
    return {"channel_id": channel_id, **res}
