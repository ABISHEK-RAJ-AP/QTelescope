"""Booking rules, project quotas, rate card and usage for the reservations workspace.

Every limit is empty by default, so nothing changes until someone sets it. File-backed like
the reservation store. Booking rules and reservation-hour quotas are enforced when a booking is
made or approved. Job counts and QPU seconds are only tracked: this platform does not submit jobs.
"""
from __future__ import annotations

import json
import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.analytics.job_timing import job_timing_fields
from app.models.entities import JobRecordModel

_LOCK = threading.Lock()
_STORE = Path(__file__).resolve().parents[2] / "data" / "governance_controls.json"
ALL_PROJECTS = "*"

DEFAULT_POLICY: Dict[str, Any] = {
    "rules": {
        "min_minutes": None,
        "max_hours": None,
        "min_notice_hours": None,
        "max_advance_days": None,
        "buffer_minutes": None,
        "max_open_per_project": None,
        "require_project": False,
        "block_double_booking": False,
        "no_self_approval": False,
    },
    "quotas": [],
    "blackouts": [],
    "devices": {},
    "rates": {"currency": "INR", "per_reservation_hour": None, "per_qpu_second": None, "per_1k_shots": None},
    "warn_pct": 80,
}


def utc(value: Any) -> Optional[datetime]:
    """ISO text or datetime to aware UTC. A time without an offset is read as UTC."""
    if not value:
        return None
    if not isinstance(value, datetime):
        try:
            value = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        except ValueError:
            return None
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _read() -> Dict[str, Any]:
    try:
        data = json.loads(_STORE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def load_policy(tenant_id: str) -> Dict[str, Any]:
    saved = _read().get(tenant_id) or {}
    policy = json.loads(json.dumps(DEFAULT_POLICY))
    for key, value in saved.items():
        if isinstance(policy.get(key), dict):
            policy[key].update(value)
        else:
            policy[key] = value
    return policy


def save_policy(tenant_id: str, policy: Dict[str, Any]) -> Dict[str, Any]:
    with _LOCK:
        data = _read()
        data[tenant_id] = policy
        _STORE.parent.mkdir(parents=True, exist_ok=True)
        tmp = _STORE.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
        tmp.replace(_STORE)
    return load_policy(tenant_id)


def quota_for(policy: Dict[str, Any], project_id: Optional[str], dimension: str) -> Optional[float]:
    """The project's own limit, else the limit that applies to every project."""
    found = {q["project_id"]: q["limit"] for q in policy["quotas"] if q["dimension"] == dimension}
    return found.get(project_id or "", found.get(ALL_PROJECTS))


def quota_blocks(policy: Dict[str, Any], project_id: Optional[str], dimension: str) -> bool:
    found = {q["project_id"]: q.get("mode", "block") for q in policy["quotas"] if q["dimension"] == dimension}
    return found.get(project_id or "", found.get(ALL_PROJECTS, "block")) == "block"


def booked_hours(row: Dict[str, Any]) -> float:
    """Hours a booking uses. Cancelled counts nothing; released early counts up to the release."""
    start, end = utc(row.get("window_start")), utc(row.get("window_end"))
    if row.get("state") in ("cancelled", "rejected") or not start or not end:
        return 0.0
    if row.get("state") == "released":
        released = utc(row.get("updated_at"))
        if released:
            end = min(end, released)
    return max(0.0, (end - start).total_seconds() / 3600.0)


def _month(value: datetime) -> tuple:
    return value.year, value.month


def violations(
    policy: Dict[str, Any],
    candidate: Dict[str, Any],
    existing: List[Dict[str, Any]],
    *,
    now: Optional[datetime] = None,
    approving: bool = False,
) -> List[str]:
    """Why a booking may not be made (or approved). Empty list means it may."""
    rules = policy["rules"]
    now = now or datetime.now(timezone.utc)
    start, end = utc(candidate.get("window_start")), utc(candidate.get("window_end"))
    if not start or not end or end <= start:
        return ["End must be after start."]
    out: List[str] = []
    if approving and end <= now:
        out.append("This booking's time has already passed.")
    project = candidate.get("project_id")
    resource = candidate.get("resource_ref")
    others = [r for r in existing if r.get("reservation_id") != candidate.get("reservation_id")]
    minutes = (end - start).total_seconds() / 60.0

    device = policy.get("devices", {}).get(resource) or {}
    if not approving and device.get("bookable") is False:
        out.append("This device is not open for booking.")
    if device.get("max_hours") and minutes > device["max_hours"] * 60:
        out.append(f"Longer than this device's {device['max_hours']:g} hour maximum.")

    if rules["min_minutes"] and minutes < rules["min_minutes"]:
        out.append(f"Shorter than the {rules['min_minutes']:g} minute minimum.")
    if rules["max_hours"] and minutes > rules["max_hours"] * 60:
        out.append(f"Longer than the {rules['max_hours']:g} hour maximum.")
    if not approving:
        if rules["min_notice_hours"] and start < now + timedelta(hours=rules["min_notice_hours"]):
            out.append(f"Needs at least {rules['min_notice_hours']:g} hours notice.")
        if rules["max_advance_days"] and start > now + timedelta(days=rules["max_advance_days"]):
            out.append(f"Starts more than {rules['max_advance_days']:g} days ahead.")
        open_rows = [
            r for r in others
            if r.get("project_id") == project and r.get("state") in ("requested", "active")
            and (utc(r.get("window_end")) or now) > now
        ]
        if rules["max_open_per_project"] and len(open_rows) >= rules["max_open_per_project"]:
            out.append(f"Project already has {len(open_rows)} open bookings (limit {rules['max_open_per_project']:g}).")
    if rules["require_project"] and not project:
        out.append("A project is required.")

    for window in policy["blackouts"]:
        b_start, b_end = utc(window.get("start")), utc(window.get("end"))
        if window.get("resource_ref") in (ALL_PROJECTS, resource) and b_start and b_end and start < b_end and end > b_start:
            out.append(f"Overlaps a blocked period: {window.get('reason') or 'maintenance'}.")

    buffer = timedelta(minutes=rules["buffer_minutes"] or 0)
    # A request only competes with approved bookings at approval time, with all open ones before.
    competing = ("active",) if approving else ("requested", "active")
    if rules["block_double_booking"]:
        for r in others:
            r_start, r_end = utc(r.get("window_start")), utc(r.get("window_end"))
            if (r.get("resource_ref") == resource and r.get("state") in competing and r_start and r_end
                    and start < r_end + buffer and end > r_start - buffer):
                out.append("Another booking holds this device at that time" + (" (including the gap between bookings)." if buffer else "."))
                break

    cap = quota_for(policy, project, "reservation_hours_month")
    if cap is not None and quota_blocks(policy, project, "reservation_hours_month"):
        used = sum(
            booked_hours(r) for r in others
            if r.get("project_id") == project and (s := utc(r.get("window_start"))) and _month(s) == _month(start)
        )
        if used + minutes / 60.0 > cap + 1e-9:
            out.append(f"Would use {used + minutes / 60.0:g} of the project's {cap:g} booked hours that month.")
    return out


def usage(
    db: Session,
    policy: Dict[str, Any],
    reservations: List[Dict[str, Any]],
    *,
    days: int = 30,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Per project: booked hours, jobs, QPU seconds, shots and estimated cost, plus quota standing."""
    now = now or datetime.now(timezone.utc)
    since = now - timedelta(days=days)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    projects: Dict[str, Dict[str, Any]] = {}
    current: Dict[str, Dict[str, float]] = {}
    daily: Dict[str, Dict[str, float]] = {}

    def row(name: str) -> Dict[str, Any]:
        return projects.setdefault(name, {"project_id": name, "booked_hours": 0.0, "jobs": 0, "qpu_seconds": 0.0, "shots": 0})

    def standing(name: str) -> Dict[str, float]:
        return current.setdefault(name, {"reservation_hours_month": 0.0, "qpu_seconds_month": 0.0, "jobs_day": 0.0})

    def day(value: datetime) -> Dict[str, float]:
        return daily.setdefault(value.date().isoformat(), {"booked_hours": 0.0, "qpu_seconds": 0.0, "jobs": 0})

    for r in reservations:
        start, hours, name = utc(r.get("window_start")), booked_hours(r), r.get("project_id") or ""
        if not start or not hours:
            continue
        if since <= start <= now:
            row(name)["booked_hours"] += hours
            day(start)["booked_hours"] += hours
        if _month(start) == _month(now):
            standing(name)["reservation_hours_month"] += hours

    earliest = min(since, month_start).replace(tzinfo=None)
    for job in db.query(JobRecordModel).filter(JobRecordModel.submitted_at >= earliest):
        tags = job.tags if isinstance(job.tags, dict) else {}
        name, when = tags.get("project") or "", utc(job.submitted_at)
        seconds = job_timing_fields(job).get("runtime") or 0.0
        if since <= when <= now:
            p = row(name)
            p["jobs"] += 1
            p["qpu_seconds"] += seconds
            p["shots"] += tags.get("shots") or 0
            day(when)["qpu_seconds"] += seconds
            day(when)["jobs"] += 1
        if when >= month_start:
            standing(name)["qpu_seconds_month"] += seconds
        if when >= day_start:
            standing(name)["jobs_day"] += 1

    rates = policy["rates"]
    priced = any(rates.get(k) is not None for k in ("per_reservation_hour", "per_qpu_second", "per_1k_shots"))
    for p in projects.values():
        p["estimated_cost"] = round(
            p["booked_hours"] * (rates.get("per_reservation_hour") or 0)
            + p["qpu_seconds"] * (rates.get("per_qpu_second") or 0)
            + p["shots"] / 1000.0 * (rates.get("per_1k_shots") or 0), 2) if priced else None
        p["booked_hours"] = round(p["booked_hours"], 2)
        p["qpu_seconds"] = round(p["qpu_seconds"], 1)

    named = {q["project_id"] for q in policy["quotas"] if q["project_id"] != ALL_PROJECTS}
    quota_rows: List[Dict[str, Any]] = []
    for name in sorted(named | set(current)):
        for dimension in ("reservation_hours_month", "qpu_seconds_month", "jobs_day"):
            limit = quota_for(policy, name, dimension)
            if limit is None:
                continue
            used = round(standing(name)[dimension], 2)
            projected = None
            if dimension == "qpu_seconds_month" and used:
                next_month = (month_start + timedelta(days=32)).replace(day=1)
                elapsed = max((now - month_start) / (next_month - month_start), 1 / 30)
                projected = round(used / elapsed, 1)
            pct = round(100.0 * used / limit, 1) if limit else (100.0 if used else 0.0)
            quota_rows.append({
                "project_id": name, "dimension": dimension, "limit": limit, "used": used, "pct": pct,
                "status": "over" if used > limit else "warn" if pct >= policy["warn_pct"] else "ok",
                "enforced": dimension == "reservation_hours_month" and quota_blocks(policy, name, dimension),
                "projected": projected,
            })

    return {
        "days": days,
        "projects": sorted(projects.values(), key=lambda p: (-p["booked_hours"], -p["qpu_seconds"], p["project_id"])),
        "daily": [{"date": d, **{k: round(v, 2) for k, v in values.items()}} for d, values in sorted(daily.items())],
        "quotas": quota_rows,
        "currency": rates.get("currency") or "INR",
        "priced": priced,
    }
