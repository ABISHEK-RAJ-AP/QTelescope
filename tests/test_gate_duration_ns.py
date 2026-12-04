from app.core.metric_bounds import clamp_gate_duration_ns
from app.normalizers.telemetry_normalizer import TelemetryNormalizer
from app.services.health_vector_builder import _reference_t_gate_us, _t_gate_us


class _Gate:
    def __init__(self, gate_duration):
        self.gate_duration = gate_duration


def test_clamp_gate_duration_ns_accepts_ibm_nanoseconds():
    assert clamp_gate_duration_ns(220.0) == 220.0
    assert clamp_gate_duration_ns(35.0) == 35.0


def test_sub_nanosecond_duration_is_not_rescaled():
    assert clamp_gate_duration_ns(0.5) == 0.5
    assert clamp_gate_duration_ns(0.22) == 0.22


def test_normalize_gate_stores_nanoseconds():
    row = TelemetryNormalizer.normalize_gate_metric(
        {"gate_name": "cz", "qubits": [0, 1], "gate_length": 220.0, "error_rate": 0.02},
        "ibm_test",
    )
    assert row["gate_duration"] == 220.0


def test_t_gate_us_no_sub_200_microsecond_misread():
    """Durations stored as ns (e.g. 60–220) must not be treated as whole microseconds."""
    gates = [_Gate(60.0), _Gate(200.0)]
    assert abs(_t_gate_us(gates) - 0.13) < 1e-9


def test_reference_t_gate_prefers_2q_for_cz():
    g1 = [_Gate(35.0)]
    g2 = [_Gate(220.0)]
    assert abs(_reference_t_gate_us(g1, g2) - 0.22) < 1e-9