#!/usr/bin/env python3
"""Discover hardware via provider adapters and persist into the database (no mock catalog seed)."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.core.config import settings  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.core.provenance import MOCK_BACKEND_IDS  # noqa: E402
from app.discovery.hardware_discovery import HardwareDiscoveryEngine  # noqa: E402
from app.models.entities import BackendModel  # noqa: E402
from app.services.backend_purge import purge_backend  # noqa: E402
from app.services.fleet_hygiene import resolve_orphan_backend_alerts  # noqa: E402


def ingest(*, purge_mock_catalog: bool) -> dict:
    if settings.ENABLE_MOCK_DATA:
        print(
            "WARN: ENABLE_MOCK_DATA=true — mock adapters may still fabricate data. "
            "Set ENABLE_MOCK_DATA=false for live-only ingest.",
            file=sys.stderr,
        )

    db = SessionLocal()
    removed: list[str] = []
    try:
        if purge_mock_catalog:
            for bid in sorted(MOCK_BACKEND_IDS):
                if db.query(BackendModel).filter(BackendModel.backend_id == bid).first():
                    purge_backend(db, bid)
                    removed.append(bid)
            db.commit()
            if removed:
                print(f"Purged mock catalog backends: {', '.join(removed)}")

        orphans = resolve_orphan_backend_alerts(db)
        if orphans:
            print(f"Resolved orphan alerts: {orphans}")
        result = HardwareDiscoveryEngine.run_auto_discovery(db)
        db.commit()
        backends = [r[0] for r in db.query(BackendModel.backend_id).all()]
        print(f"Live ingest complete — {len(backends)} backend(s): {', '.join(sorted(backends)) or 'none'}")
        print(f"Discovery summary: {result.get('total_backends_discovered', 0)} touched this cycle")
        return {"removed_mock": removed, "backends": backends, "discovery": result}
    finally:
        db.close()


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument(
        "--purge-mock-catalog",
        action="store_true",
        default=True,
        help="Remove canonical mock backend IDs before discovery (default: on)",
    )
    p.add_argument(
        "--keep-mock-rows",
        action="store_true",
        help="Skip purging mock catalog backends (opposite of --purge-mock-catalog)",
    )
    args = p.parse_args()
    purge = args.purge_mock_catalog and not args.keep_mock_rows
    try:
        ingest(purge_mock_catalog=purge)
        return 0
    except Exception as exc:
        print(f"ingest_live_fleet failed: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())