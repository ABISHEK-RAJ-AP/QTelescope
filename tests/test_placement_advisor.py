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