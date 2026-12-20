import app.models.entities  # noqa: F401
from app.core.database import Base, SessionLocal, engine
from app.services.placement_advisor import PlacementRequest, advise_placement


def test_advisor_returns_advisory_payload():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        body = PlacementRequest(n_qubits=1, n_two_qubit_gates=0)
        out = advise_placement(db, body)
        assert out["advisory"] is True
        assert "ranked_backends" in out
        assert "exclusions" in out
    finally:
        db.close()

def test_placement_request_rejects_out_of_range_values():
    import pytest
    from pydantic import ValidationError
    from app.services.placement_advisor import PlacementRequest

    assert PlacementRequest(n_qubits=4, shots=1024).depth == 1
    for bad in ({"n_qubits": 0}, {"n_qubits": 513}, {"n_qubits": 4, "shots": 10_000_001},
                {"n_qubits": 4, "depth": 0}, {"n_qubits": 4, "n_two_qubit_gates": -1}):
        with pytest.raises(ValidationError):
            PlacementRequest(**bad)
