"""Every measured qubit can be misread, so readout error compounds with circuit width."""
from app.services.placement_advisor import _esp_estimate, _pick_layout


def test_readout_error_applies_per_measured_qubit():
    one = _esp_estimate(0.0, 0.0, 0.02, 0, 0, 1024, n_qubits=1)
    ten = _esp_estimate(0.0, 0.0, 0.02, 0, 0, 1024, n_qubits=10)
    assert abs(one - 0.98) < 1e-12
    assert abs(ten - 0.98 ** 10) < 1e-12


def test_layout_is_connected_and_low_error():
    rows = [{"qubit_index": i, "readout_error": e} for i, e in enumerate([0.09, 0.01, 0.02, 0.01, 0.001])]
    chain = [{"source_qubit": i, "target_qubit": i + 1} for i in range(3)]  # qubit 4 is isolated
    assert sorted(_pick_layout(rows, chain, 3)) == [1, 2, 3]
