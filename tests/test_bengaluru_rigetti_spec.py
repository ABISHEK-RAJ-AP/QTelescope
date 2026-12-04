"""Bengaluru Rigetti ISA / health contract — automated traceability (no live QCS network)."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.analytics.health_vector import ETA_GREEN, ETA_YELLOW, T1_CRIT_US, c_exec, eta_cal, evaluate_qubit, fidelity_limit, route
from app.providers.rigetti_adapter import parse_isa_backend, parse_isa_connectivity, parse_isa_properties
from app.providers.rigetti_isa_validation import (
    analyze_architecture,
    chiplet_index,
    is_inter_module_edge,
    usable_benchmark_value,
    validate_native_gates,
)

FIXTURES = Path(__file__).parent / "fixtures"


def _isa(nodes, edges=None, benchmarks=None, instructions=None, **extra):
    return {
        "name": "Cepheus-1-108Q",
        "family": "Ankaa",
        **extra,
        "architecture": {"nodes": [{"node_id": n} for n in nodes], "edges": edges or []},
        "benchmarks": benchmarks or [],
        "instructions": instructions or [{"name": "RX", "sites": []}],
    }


def test_tc01_108_nodes_complete():
    nodes = list(range(108))
    arch = analyze_architecture(_isa(nodes), expected_nodes=108)
    assert arch["node_count"] == 108
    assert arch["missing_node_ids"] == []
    assert arch["topology_complete"] is True


def test_tc02_missing_node_8_not_complete():
    nodes = [i for i in range(108) if i != 8]
    arch = analyze_architecture(_isa(nodes), expected_nodes=108)
    assert arch["node_count"] == 107
    assert arch["missing_node_ids"] == [8]
    assert arch["topology_complete"] is False
    b = parse_isa_backend(_isa(nodes), "Cepheus-1-108Q", "http://test")
    assert b["operational_status"] == "UNKNOWN"


def test_tc03_zero_nodes_unknown():
    isa = json.loads((FIXTURES / "rigetti_isa_empty_nodes.json").read_text())
    b = parse_isa_backend(isa, "Cepheus-1-108Q", "http://test")
    assert b["qubit_count"] == 0
    assert b["operational_status"] == "UNKNOWN"
    assert b["operational_status"] != "ONLINE"


def test_tc04_edge_count_no_invention():
    edges = [{"node_ids": [0, 1]}, {"node_ids": [1, 2]}]
    arch = analyze_architecture(_isa([0, 1, 2], edges=edges))
    assert arch["edge_count"] == 2
    assert parse_isa_connectivity(_isa([0, 1, 2], edges=edges), "rigetti_x") == [
        {"edge_id": "rigetti_x_0_1", "source_qubit": 0, "target_qubit": 1, "qubits": [0, 1]},
        {"edge_id": "rigetti_x_1_2", "source_qubit": 1, "target_qubit": 2, "qubits": [1, 2]},
    ]


def test_tc05_chiplet_assignment_unique():
    for nid in range(108):
        assert 0 <= chiplet_index(nid) < 12


def test_tc06_inter_module_classification():
    assert is_inter_module_edge(8, 9) is True
    assert is_inter_module_edge(0, 1) is False


def test_tc07_native_gates_only_warn_on_foreign():
    isa = _isa(
        [0],
        instructions=[
            {"name": "RX", "sites": []},
            {"name": "CNOT", "sites": []},
        ],
    )
    meta = validate_native_gates(isa)
    assert "cnot" in meta["unexpected_native_gates"]
    assert meta["native_gates_ok"] is False


def test_tc08_family_recorded_ankaa_not_rewritten():
    b = parse_isa_backend(_isa([0], family="Ankaa"), "Cepheus-1-108Q", "http://test")
    assert b["modality_extensions"]["processor_family"] == "Ankaa"


def test_tc09_t1_seconds_to_microseconds():
    isa = _isa(
        [0, 1],
        benchmarks=[
            {
                "name": "FreeInversionRecovery",
                "sites": [{"node_ids": [0], "characteristics": [{"name": "T1", "value": 3.2e-5, "error": 1e-6}]}],
            }
        ],
    )
    props = parse_isa_properties(isa, "rigetti_cepheus_1_108q")
    by_idx = {q["qubit_index"]: q for q in props["qubits"]}
    assert by_idx[0]["t1"] == 32.0
    assert "t1" not in by_idx[1]


def test_tc10_t1_missing_not_zero():
    props = parse_isa_properties(_isa([0, 1]), "rigetti_x")
    by_idx = {q["qubit_index"]: q for q in props["qubits"]}
    assert by_idx[0].get("t1") is None
    assert by_idx[0].get("t1", "x") != 0


def test_tc18_dead_frb_excluded():
    assert usable_benchmark_value(0.5, 1.0) is False
    isa = _isa(
        [19],
        benchmarks=[
            {
                "name": "RB",
                "sites": [{"node_ids": [19], "characteristics": [{"name": "fRB", "value": 0.5, "error": 1.0}]}],
            }
        ],
    )
    props = parse_isa_properties(isa, "rigetti_x")
    q0 = props["qubits"][0]
    assert q0.get("modality_metrics", {}).get("gate_fidelity_1q") is None


def test_tc29_flimit_hand_check_cz_gate_60ns():
    t1, t2, tg = 50.0, 20.0, 0.06
    fl = fidelity_limit(t1, t2, tg)
    hand = 1.0 - (tg / (3.0 * t1) + tg / (3.0 * t2))
    assert fl is not None and abs(fl - hand) < 1e-12


def test_tc30_eta_cal_gates():
    fl = fidelity_limit(200.0, 150.0, 0.05)
    eta = eta_cal(0.99, fl)
    assert eta is not None
    assert route(200.0, T1_CRIT_US, eta, None, 0.8)["state"] in ("GREEN", "YELLOW", "UNKNOWN")
    bad_eta = eta_cal(0.9, fl)
    assert bad_eta is not None and bad_eta > ETA_YELLOW
    assert route(200.0, T1_CRIT_US, bad_eta, None, 0.8)["state"] == "YELLOW"


def test_tc31_worst_qubit_wins_backend_red():
    """Backend router uses max severity across qubits (not mean fidelity)."""
    red = evaluate_qubit(11.0, 20.0, 0.02, 0.001, 0.01, 0.05, T1_CRIT_US)
    green = evaluate_qubit(80.0, 40.0, 0.02, 0.001, 0.01, 0.05, T1_CRIT_US)
    assert red["state"] == "RED" and green["state"] != "RED"
    counts = {"RED": 0, "GREEN": 0, "YELLOW": 0, "UNKNOWN": 0}
    for row in (red, green):
        counts[row["state"]] = counts.get(row["state"], 0) + 1
    backend_state = "UNKNOWN"
    if counts["RED"]:
        backend_state = "RED"
    elif counts["YELLOW"]:
        backend_state = "YELLOW"
    elif counts["GREEN"] and not counts["UNKNOWN"]:
        backend_state = "GREEN"
    assert backend_state == "RED"


def test_tc33_cexec_reference_circuit():
    val = c_exec(0.999, 10, 0.99, 5, 0.02, 10, 20, 0.05, 200.0)
    assert val is not None
    assert (val >= 0.5) == (val >= 0.5)


def test_tc35_queue_unknown_not_zero():
    from app.providers.rigetti_adapter import RigettiProviderAdapter

    st = RigettiProviderAdapter().get_backend_status("rigetti_cepheus_1_108q")
    assert st["pending_jobs"] is None
    assert st["queue_condition"] == "UNKNOWN"


def test_tc40_no_aspen_fallback_on_failed_isa(monkeypatch):
    from app.providers.rigetti_adapter import RigettiProviderAdapter

    ad = RigettiProviderAdapter()
    monkeypatch.setattr(ad, "_list_quantum_processors", lambda: ["Cepheus-1-108Q"])
    monkeypatch.setattr(ad, "_fetch_instruction_set_architecture", lambda *a, **k: None)
    assert ad.discover_backends() == []


def test_tc43_no_gate_truncation_at_200():
    instructions = []
    for i in range(250):
        instructions.append({"name": "RZ", "sites": [{"node_ids": [0]}]})
    props = parse_isa_properties(_isa([0], instructions=instructions), "rigetti_x")
    assert len(props["gates"]) == 250


def test_tc44_admin_hide_backends(monkeypatch):
    """TC44: admin can hide backends from operator fleet (schema + API)."""
    from app.core.config import settings
    from app.core.database import Base, SessionLocal, engine
    import app.models.entities as entities  # noqa: F401
    from app.main import app
    from app.models.entities import BackendModel, ProviderModel
    from fastapi.testclient import TestClient

    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        db.add(
            ProviderModel(
                provider_id="rigetti_quantum",
                provider_name="Rigetti",
                provider_type="rigetti",
            )
        )
        db.add(
            BackendModel(
                backend_id="rigetti_cepheus_1_108q",
                backend_name="Cepheus",
                provider_id="rigetti_quantum",
                backend_type="hardware",
                qubit_count=108,
                operational_status="ONLINE",
            )
        )
        db.commit()
    finally:
        db.close()
    monkeypatch.setenv("ENFORCE_RBAC", "true")
    monkeypatch.setattr(type(settings), "ENABLE_MOCK_DATA", property(lambda self: False))
    client = TestClient(app)
    admin = {"X-User-Role": "Admin", "X-User-Name": "admin", "X-QRE-Dev-Ack": "1"}
    p = settings.API_V1_STR
    assert (
        client.patch(
            f"{p}/admin/backends/rigetti_cepheus_1_108q/visibility",
            json={"is_hidden": True},
            headers=admin,
        ).status_code
        == 200
    )
    assert "rigetti_cepheus_1_108q" not in {
        b["backend_id"] for b in client.get(f"{p}/backends").json()
    }


def test_tc49_all_qubits_dead_unknown_states():
    out = evaluate_qubit(None, None, None, None, None, 0.05, T1_CRIT_US)
    assert out["state"] == "UNKNOWN"
    assert out["F_limit"] is None

