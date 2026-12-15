"""Facility MQTT ingest boundary."""
from __future__ import annotations

from app.facility.mqtt_subscriber import mqtt_runtime_status


def mqtt_ingest_status() -> dict:
    rt = mqtt_runtime_status()
    status = rt.get("status") or "DISABLED"
    note = rt.get("note") or ""
    if status == "LIVE":
        note = (
            f"Connected to {rt.get('broker')} topic {rt.get('topic')}. "
            f"{rt.get('messages_received', 0)} sample(s) ingested."
        )
    elif status == "DISABLED":
        note = note or "REST + JSON inbox ingest are live; MQTT optional via FACILITY_MQTT_BROKER."
    return {
        "status": status,
        "connected": bool(rt.get("connected")),
        "broker": rt.get("broker"),
        "topic": rt.get("topic"),
        "messages_received": rt.get("messages_received", 0),
        "last_error": rt.get("last_error"),
        "note": note,
        "alternatives": ["/api/v1/environment/ingest", "/api/v1/environment/inbox/scan"],
        "env": {
            "FACILITY_MQTT_BROKER": "host or host:port",
            "FACILITY_MQTT_TOPIC": "default qtelescope/facility/env",
            "FACILITY_MQTT_ENABLED": "default on when broker set",
        },
    }
