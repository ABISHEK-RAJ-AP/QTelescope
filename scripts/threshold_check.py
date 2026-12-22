"""How often stored calibration data would trip the T1 floor, to judge the threshold on real data.

    python scripts/threshold_check.py [days]

It does not prove a threshold is right. It shows how many qubits each candidate value would flag,
so someone who knows the device can choose one.
"""
import datetime as dt
import sys

from app.core.database import SessionLocal
from app.models.entities import BackendModel, BackendTelemetryModel, QubitTelemetryModel

FLOORS_US = (30, 40, 50, 80)
MIN_DAYS = 14


def report(db, days: int = MIN_DAYS):
    since = dt.datetime.utcnow() - dt.timedelta(days=days)
    out = []
    for backend in db.query(BackendModel).filter(BackendModel.qpu_modality == "superconducting"):
        rows = (
            db.query(QubitTelemetryModel.timestamp, QubitTelemetryModel.t1)
            .filter(QubitTelemetryModel.backend_id == backend.backend_id, QubitTelemetryModel.timestamp >= since)
            .all()
        )
        values = [r.t1 for r in rows if r.t1 is not None]
        sources = {
            s for (s,) in db.query(BackendTelemetryModel.telemetry_source)
            .filter(BackendTelemetryModel.backend_id == backend.backend_id, BackendTelemetryModel.timestamp >= since)
            .distinct()
        }
        covered = len({r.timestamp.date() for r in rows if r.t1 is not None})
        out.append({
            "backend_id": backend.backend_id,
            "days_with_data": covered,
            "sources": sorted(s for s in sources if s),
            "samples": len(values),
            "below_pct": {f: round(100.0 * sum(v < f for v in values) / len(values), 2) for f in FLOORS_US} if values else {},
            "enough": covered >= MIN_DAYS and bool(sources) and not any("sim" in (s or "") or "mock" in (s or "") for s in sources),
        })
    return out


if __name__ == "__main__":
    with SessionLocal() as session:
        for row in report(session, int(sys.argv[1]) if len(sys.argv) > 1 else MIN_DAYS):
            print(f"{row['backend_id']}: {row['days_with_data']} day(s), {row['samples']} T1 samples, source {row['sources'] or 'unknown'}")
            for floor, pct in row["below_pct"].items():
                print(f"    floor {floor} us would flag {pct}% of samples")
            if not row["enough"]:
                print(f"    NOT enough to judge: needs {MIN_DAYS} days of live (not simulated) data")
