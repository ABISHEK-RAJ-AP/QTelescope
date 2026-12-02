#!/usr/bin/env python3
"""VM prep: Rigetti 108Q credible demo (.env + fleet hygiene + discovery)."""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.core.database import SessionLocal  # noqa: E402
from app.core.env_file import (  # noqa: E402
    env_updates_for_rigetti_credible_demo,
    sync_process_env,
    upsert_env_file,
)
from app.services.rigetti_demo import apply_rigetti_credible_fleet  # noqa: E402


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--env-only", action="store_true", help="Update .env only, skip DB fleet prep")
    args = p.parse_args()

    updates = env_updates_for_rigetti_credible_demo()
    upsert_env_file(updates)
    sync_process_env(updates)
    print("Updated .env for Rigetti credible demo:")
    for k, v in updates.items():
        print(f"  {k}={v}")

    if args.env_only:
        print("Skipped fleet prep (--env-only). Restart API or run discovery after reload.")
        return 0

    db = SessionLocal()
    try:
        result = apply_rigetti_credible_fleet(db)
    finally:
        db.close()

    print(f"Purged backends: {result.get('purged_backend_ids') or 'none'}")
    print(f"Resolved orphan alerts: {result.get('orphan_alerts_resolved', 0)}")
    print(f"Deduped open alerts: {result.get('alerts_deduped', 0)}")
    print(f"Fleet ({len(result.get('backends') or [])}): {', '.join(result.get('backends') or []) or 'none'}")
    disc = result.get("discovery") or {}
    print(f"Discovery touched {disc.get('total_backends_discovered', 0)} backend(s) this cycle")
    if not result.get("backends"):
        print("WARN: No Rigetti backends in registry — check network to api.qcs.rigetti.com", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())