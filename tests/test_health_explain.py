from app.analytics.health_explain import explain_backend, explain_qubit
from app.api import health


def test_explain_qubit_red():
    vec = {
        "qubit_index": 3,
        "t1": 35.0,
        "t2": 18.11,
        "state": "RED",
        "action": "ADVISORY_QUARANTINE",
        "reasons": ["T1 35.0 µs < T1_crit 40.0 µs"],
        "F_limit": 0.99,
        "eta_cal": 1.1,
        "delta_cal": 0.2,
        "C_exec": 0.8,
        "confidence": "high",
        "missing_components": [],
    }
    out = explain_qubit(vec, t1_crit=40.0)
    assert out["router_state"] == "RED"
    assert any(c["id"] == "t1" and c["status"] == "BREACH" for c in out["components"])
    t2 = next(c for c in out["components"] if c["id"] == "t2")
    assert (t2["value"], t2["unit"], t2["status"]) == (18.11, "µs", "INPUT")


def test_explain_reports_missing_t2_and_measured_gate_duration_separately():
    vec = {"t1": 53.08, "t2": None, "confidence": "limited"}
    components = {c["id"]: c for c in explain_qubit(vec, t_gate_us=0.22)["components"]}
    assert components["t2"]["status"] == "MISSING"
    assert components["t2"]["value"] is None
    assert components["F_limit"]["note"] == "Missing: T2."

    components = {c["id"]: c for c in explain_qubit({**vec, "t2": 18.11}, t_gate_us=None)["components"]}
    assert components["t2"]["status"] == "INPUT"
    assert components["F_limit"]["note"] == "Missing: measured gate duration."


def test_explain_routes_preserve_unconfigured_t1_threshold(monkeypatch):
    qubit = {"qubit_index": 0, "t1": 320.0, "t2": 285.0, "state": "UNKNOWN"}
    backend = {"backend_id": "sim", "t1_crit_us": None, "t_gate_us": 0.035, "qubits": [qubit]}
    monkeypatch.setattr(health, "get_health_vector", lambda _: {"t1_crit_us": 40.0, "backends": [backend]})
    for evidence in (
        health.explain_qubit_health("sim", 0, None),
        health.explain_backend_health("sim", None)["flagged_qubit_explanations"][0],
        health.explain_fleet_health(None)["backends"][0]["flagged_qubit_explanations"][0],
    ):
        t1 = next(c for c in evidence["components"] if c["id"] == "t1")
        assert t1["status"] == "UNASSESSED"
        assert t1["value"] == 320.0
        assert "40.0" not in t1["note"]


def test_explain_backend_dominant_reason():
    backend = {
        "backend_id": "b1",
        "backend_name": "B1",
        "router": "YELLOW",
        "recommended_action": "RECALIBRATE",
        "confidence": "limited",
        "counts": {"YELLOW": 2},
        "vector": {},
        "qubits": [
            {"qubit_index": 0, "state": "YELLOW", "reasons": ["η_cal 1.60 > 1.5"], "t1": 100.0},
            {"qubit_index": 1, "state": "YELLOW", "reasons": ["η_cal 1.60 > 1.5"], "t1": 100.0},
        ],
    }
    out = explain_backend(backend, t1_crit=40.0)
    assert out["dominant_reasons"][0]["qubit_count"] == 2
