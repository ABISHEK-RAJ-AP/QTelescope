"""P0 contracts: explicit units, unknown timestamps, unknown queues, honest capabilities."""
from __future__ import annotations

import math

from app.analytics.health_vector import fidelity_limit, idle_markovian_average_fidelity
from app.core.metric_bounds import clamp_gate_duration_ns
from app.core.unit_convert import to_megahertz, to_microseconds, to_nanoseconds
from app.metrics.capabilities import metrics_for_provider
from app.normalizers.telemetry_normalizer import TelemetryNormalizer
from app.providers.ibm_properties import parse_ibm_backend_properties
from app.providers.ionq_adapter import IonQProviderAdapter
from app.providers.rigetti_isa_validation import analyze_architecture, operational_status_for_isa
from app.services.health_vector_builder import _reference_t_gate_us, legacy_backend_card
from app.services.placement_advisor import _esp_estimate


def test_duration_units_are_explicit():
    assert to_microseconds(97.0359885755, "us") == 97.0359885755
    assert abs(to_microseconds(0.0000970359885755, "s") - 97.0359885755) < 1e-9
    assert to_microseconds(97.0359885755, None) is None
    assert abs(to_nanoseconds(6.8e-8, "s") - 68.0) < 1e-6
    assert to_nanoseconds(0.5, "ns") == 0.5
    assert clamp_gate_duration_ns(0.5) == 0.5


def test_anharmonicity_keeps_sign_and_converts_ghz_to_mhz():
    assert abs(to_megahertz(-0.3376, "GHz") - (-337.6)) < 1e-9
    assert to_megahertz(-0.3376, None) is None


def test_ibm_microseconds_are_not_scaled_again_and_missing_date_stays_unknown():
    parsed = parse_ibm_backend_properties({
        "qubits": [[{
            "name": "T1",
            "value": 97.0359885755,
            "unit": "us",
            "date": "2024-06-01T00:00:00Z",
        }, {
            "name": "anharmonicity",
            "value": -0.3376,
            "unit": "GHz",
        }]],
        "gates": [{
            "name": "sx",
            "qubits": [0],
            "parameters": [{"name": "gate_length", "value": 0.5, "unit": "ns"}],
        }],
    })
    assert parsed["calibration_timestamp"] is None
    assert abs(parsed["qubits"][0]["t1"] - 97.0359885755) < 1e-9
    assert parsed["qubits"][0]["source_timestamp"] == "2024-06-01T00:00:00Z"
    assert abs(parsed["qubits"][0]["modality_metrics"]["anharmonicity_mhz"] - (-337.6)) < 1e-9
    assert parsed["gates"][0]["gate_length"] == 0.5


def test_ibm_seconds_convert_and_missing_unit_is_dropped():
    parsed = parse_ibm_backend_properties({
        "last_update_date": "2024-06-02T00:00:00Z",
        "qubits": [[
            {"name": "T1", "value": 0.0000970359885755, "unit": "s"},
            {"name": "T2", "value": 80.0},
        ]],
    })
    assert parsed["calibration_timestamp"] == "2024-06-02T00:00:00Z"
    assert abs(parsed["qubits"][0]["t1"] - 97.0359885755) < 1e-6
    assert "t2" not in parsed["qubits"][0]
    assert "T2" in parsed["qubits"][0]["modality_metrics"]["unknown_unit_fields"]


def test_ingest_time_is_not_a_measurement_time():
    row = TelemetryNormalizer.normalize_qubit_metric({"qubit_index": 3, "t1": 32.0}, "b")
    assert row["source_timestamp"] is None
    assert row["timestamp"] is not None
    assert row["data_quality"] == "PARTIAL_MISSING"
    complete = TelemetryNormalizer.normalize_qubit_metric(
        {"qubit_index": 1, "t1": 40.0, "t2": 30.0, "readout_error": 0.01, "frequency": 5.0},
        "b",
    )
    assert complete["data_quality"] == "TIMESTAMP_UNKNOWN"
    gate = TelemetryNormalizer.normalize_gate_metric(
        {"gate_name": "rx", "qubits": [0], "gate_length": 35.0}, "b",
    )
    assert gate["source_timestamp"] is None


def test_unitless_anharmonicity_is_not_labeled_mhz():
    row = TelemetryNormalizer.normalize_qubit_metric(
        {"qubit_index": 0, "t1": 40.0, "anharmonicity": -0.34}, "b",
    )
    metrics = row["modality_metrics"]
    assert "anharmonicity_mhz" not in metrics
    assert metrics["anharmonicity_unit"] == "unknown"


def test_ionq_missing_queue_is_not_zero(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(type(settings), "ENABLE_MOCK_DATA", property(lambda self: False))
    status = IonQProviderAdapter(api_key="").get_backend_status("ionq_missing")
    assert status["pending_jobs"] is None
    assert status["jobs_listing"] == "unsupported"


def test_capabilities_match_live_adapters():
    ibm = metrics_for_provider("ibm_quantum")
    assert "t1_us" in ibm
    assert "job_status" not in ibm
    rigetti = metrics_for_provider("rigetti_quantum")
    assert "t1_us" in rigetti
    assert "queue_pending" not in rigetti
    assert "job_status" not in rigetti
    assert "calibration_timestamp" not in rigetti
    assert metrics_for_provider("ionq_quantum") == set()
    assert metrics_for_provider("cdac_quantum") == set()


def test_published_107_is_not_an_incomplete_parse_and_catalog_is_not_online():
    nodes = list(range(107))
    isa = {
        "name": "Cepheus-1-108Q",
        "architecture": {"nodes": [{"node_id": n} for n in nodes], "edges": []},
    }
    arch = analyze_architecture(isa)
    assert arch["node_count"] == 107
    assert arch["published_node_variant"] is True
    assert arch["topology_complete"] is True
    status, message = operational_status_for_isa(arch)
    assert status != "ONLINE"
    assert "Incomplete" not in message
    full = analyze_architecture({
        "name": "Cepheus-1-108Q",
        "architecture": {"nodes": [{"node_id": n} for n in range(108)], "edges": []},
    })
    status108, _ = operational_status_for_isa(full)
    assert status108 != "ONLINE"


def test_missing_gate_duration_is_not_filled_with_a_cepheus_constant():
    assert _reference_t_gate_us([], []) is None


def test_unknown_router_is_not_a_zero_health_score():
    assert legacy_backend_card({"router": "UNKNOWN", "counts": {}})["health_score"] is None
    assert legacy_backend_card({"router": "RED", "counts": {}})["health_score"] == 40.0


def test_shot_count_does_not_change_placement_probability():
    low = _esp_estimate(0.01, 0.02, 0.02, 10, 5, 1)
    high = _esp_estimate(0.01, 0.02, 0.02, 10, 5, 100_000)
    assert low == high
    assert _esp_estimate(None, 0.02, 0.02, 1, 1, 1024) is None


def test_fidelity_models_stay_distinct():
    t, t1, t2 = 0.05, 200.0, 150.0
    current = fidelity_limit(t1, t2, t)
    assert abs((1.0 - current) * 100.0 - 0.0194444) < 1e-4
    markov = idle_markovian_average_fidelity(t1, t2, t)
    independent = (3.0 + math.exp(-t / t1) + 2.0 * math.exp(-t / t2)) / 6.0
    assert abs(markov - independent) < 1e-12
    assert abs((1.0 - independent) * 100.0 - 0.015275) < 5e-4
    assert abs(current - markov) > 1e-6


def test_coupling_map_is_not_heavy_hex_and_missing_queue_is_not_zero():
    from app.providers.ibm_adapter import ibm_queue_length, ibm_topology_type

    cfg = {"coupling_map": [[0, 1], [1, 2]]}
    assert ibm_topology_type(cfg) == "unknown"
    assert ibm_topology_type({"topology": "heavy-hex"}) == "heavy-hex"
    assert ibm_queue_length({}) is None
    assert ibm_queue_length({"length_queue": 0}) == 0


def test_ionq_characterization_stays_backend_scoped():
    from app.providers.ionq_adapter import characterization_to_properties

    props = characterization_to_properties("ionq_qpu_forte", {
        "id": "char-1",
        "backend": "qpu.forte",
        "qubits": 36,
        "date": 1_700_000_000,
        "connectivity": [[0, 1], [1, 2]],
        "fidelity": {"1q": {"mean": 0.999}, "2q": {"mean": 0.99}, "spam": {"mean": 0.995}},
        "timing": {"t1": 1.0, "t2": 0.2, "1q": 1e-5, "2q": 2e-4},
    })
    assert props["qubits"] == []
    assert props["gates"] == []
    assert props["general_properties"]["timing_t1_us"] == 1_000_000.0
    assert props["general_properties"]["timing_t2_us"] == 200_000.0
    assert props["general_properties"]["characterization_scope"] == "backend"
    assert props["calibration_timestamp"].startswith("2023-11-14")
    undated = characterization_to_properties("ionq_qpu_forte", {"timing": {"t1": 1.0}})
    assert undated["calibration_timestamp"] is None


def test_frequency_drift_is_temporal_and_spatial_deviation_is_separate():
    from app.alerts.dynamic_eval import _enrich_qubits_frequency_drift, temporal_frequency_drift_mhz

    rows = _enrich_qubits_frequency_drift([
        {"qubit_index": 0, "frequency": 5.00},
        {"qubit_index": 1, "frequency": 5.02},
    ])
    assert "frequency_drift_mhz" not in rows[0]
    assert abs(rows[0]["frequency_deviation_mhz"] - 10.0) < 1e-9
    assert abs(temporal_frequency_drift_mhz([5.0, 5.0, 5.01]) - 10.0) < 1e-9
    with_history = _enrich_qubits_frequency_drift([
        {"qubit_index": 0, "frequency": 5.01, "frequency_history_ghz": [5.0, 5.01]},
    ])
    assert abs(with_history[0]["frequency_drift_mhz"] - 10.0) < 1e-9


def test_ewma_labels_itself_as_an_uncalibrated_heuristic():
    from app.analytics.anomaly_detector import analyze_metric_series

    flat = [{"t1": 40.0, "timestamp": f"t{i}"} for i in range(12)]
    out = analyze_metric_series(flat, metric_key="t1")
    assert out["status"] == "NORMAL"
    assert "Not a calibrated control chart" in out["methodology"]
    assert analyze_metric_series([{"t1": 1.0}], metric_key="t1")["status"] == "INSUFFICIENT_DATA"


def test_coupling_map_blocks_two_qubit_placement_when_disconnected():
    from app.analytics.topology_eligibility import coupling_block_reason

    missing = coupling_block_reason(
        n_qubits=2,
        n_two_qubit_gates=4,
        qubit_count=5,
        topology_type="fixed_graph",
        edges=[],
    )
    assert missing is not None
    line = coupling_block_reason(
        n_qubits=3,
        n_two_qubit_gates=1,
        qubit_count=4,
        topology_type="fixed_graph",
        edges=[{"source_qubit": 0, "target_qubit": 1}],
    )
    assert "component" in line
    assert coupling_block_reason(
        n_qubits=3,
        n_two_qubit_gates=1,
        qubit_count=3,
        topology_type="all_to_all",
        edges=[],
    ) is None
    assert coupling_block_reason(
        n_qubits=2,
        n_two_qubit_gates=0,
        qubit_count=2,
        topology_type="fixed_graph",
        edges=[],
    ) is None


def test_stored_frequency_history_is_attached_and_copied_timestamps_are_flagged():
    import datetime

    from app.alerts.frequency_history import attach_frequency_history
    from app.core.database import SessionLocal, engine
    from app.core.schema import mark_copied_timestamps_unverified
    from app.models.entities import BackendModel, ProviderModel, QubitTelemetryModel

    db = SessionLocal()
    try:
        if db.get(ProviderModel, "prov_hist") is None:
            db.add(ProviderModel(provider_id="prov_hist", provider_name="H", provider_type="test"))
        if db.get(BackendModel, "b_hist") is None:
            db.add(
                BackendModel(
                    backend_id="b_hist",
                    provider_id="prov_hist",
                    backend_name="H",
                    backend_type="hardware",
                    qubit_count=2,
                    operational_status="ONLINE",
                )
            )
        copied_at = datetime.datetime(2024, 1, 1, 0, 0, 0)
        later = datetime.datetime(2024, 1, 2, 0, 0, 0)
        db.add(
            QubitTelemetryModel(
                backend_id="b_hist",
                qubit_index=0,
                timestamp=copied_at,
                source_timestamp=copied_at,
                frequency=5.0,
                t1=40.0,
                data_quality="VALID",
            )
        )
        db.add(
            QubitTelemetryModel(
                backend_id="b_hist",
                qubit_index=0,
                timestamp=later,
                source_timestamp=copied_at,
                frequency=5.02,
                t1=40.0,
                data_quality="VALID",
            )
        )
        db.commit()
        current = {"qubit_index": 0, "frequency": 5.04}
        attach_frequency_history(db, "b_hist", [current])
        assert current["frequency_history_ghz"] == [5.0, 5.02, 5.04]
        mark_copied_timestamps_unverified(engine)
        db.expire_all()
        rows = (
            db.query(QubitTelemetryModel)
            .filter(QubitTelemetryModel.backend_id == "b_hist")
            .order_by(QubitTelemetryModel.timestamp.asc())
            .all()
        )
        assert rows[0].data_quality == "LEGACY_TIMESTAMP_UNVERIFIED"
        assert rows[0].t1 == 40.0
        assert rows[0].source_timestamp == copied_at
        assert rows[1].data_quality == "VALID"
    finally:
        db.close()
