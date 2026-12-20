"""Admin: platform data mode (demo/live) and the Rigetti demo profile."""
import logging
import os
import subprocess
import sys
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Dict, Any
from pydantic import BaseModel
from app.core.config import settings
from app.core.database import get_db
from app.models.entities import (
    BackendModel,
)
from app.core.provenance import (
    MOCK_BACKEND_IDS,
)
from app.core.rbac import require_permission
from app.core.env_file import (
    data_mode_from_env_map,
    env_updates_for_data_mode,
    env_updates_for_rigetti_credible_demo,
    read_env_file,
    sync_process_env,
    upsert_env_file,
)
from app.services.rigetti_demo import apply_rigetti_credible_fleet

_MODALITIES = ("superconducting", "trapped_ion", "neutral_atom", "simulator")

logger = logging.getLogger("admin.data_mode")

router = APIRouter(prefix="/admin", tags=["Administration"])

class PlatformDataModeUpdate(BaseModel):
    mode: Literal["demo", "live"]
    apply_fleet: bool = True


def _repo_root() -> Path:
    return Path(__file__).resolve().parents[2]


def _sync_process_env_for_mode(mode: str) -> None:
    from app.core.env_file import sync_process_env

    sync_process_env(env_updates_for_data_mode(mode))


def _run_fleet_script_for_mode(mode: str) -> dict:
    root = _repo_root()
    py = sys.executable
    run_env = {**os.environ, **env_updates_for_data_mode(mode)}
    if mode == "demo":
        steps: List[tuple[str, List[str]]] = [
            ("refresh_demo_fleet", [py, str(root / "scripts" / "refresh_demo_fleet.py"), "--force"]),
            ("enrich_demo_telemetry", [py, str(root / "scripts" / "enrich_local_demo_telemetry.py")]),
        ]
    else:
        steps = [
            ("ingest_live_fleet", [py, str(root / "scripts" / "ingest_live_fleet.py"), "--purge-mock-catalog"]),
        ]
    results: Dict[str, Any] = {}
    try:
        for step_name, cmd in steps:
            proc = subprocess.run(
                cmd,
                cwd=str(root),
                env=run_env,
                capture_output=True,
                text=True,
                timeout=600,
                check=False,
            )
            step_ok = proc.returncode == 0
            results[step_name] = {
                "ok": step_ok,
                "returncode": proc.returncode,
                "stderr_tail": (proc.stderr or "")[-800:],
                "stdout_tail": (proc.stdout or "")[-800:],
            }
            if not step_ok:
                results["ok"] = False
                results["failed_step"] = step_name
                return results
        results["ok"] = True
        return results
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "fleet_script_timeout"}
    except OSError as exc:
        return {"ok": False, "error": str(exc)[:200]}


def _mock_fleet_snapshot(db: Session) -> Dict[str, Any]:
    rows = db.query(BackendModel.backend_id).filter(BackendModel.backend_id.in_(MOCK_BACKEND_IDS)).all()
    present = {r[0] for r in rows}
    missing = sorted(MOCK_BACKEND_IDS - present)
    return {
        "mock_catalog_expected": len(MOCK_BACKEND_IDS),
        "mock_catalog_present": len(present),
        "mock_backend_ids": sorted(present),
        "mock_backend_ids_missing": missing,
        "mock_catalog_complete": not missing,
    }


@router.get("/platform-data-mode")
def get_platform_data_mode(
    db: Session = Depends(get_db),
    _: str = Depends(require_permission("platform:manage")),
):
    """Current demo vs live data mode (from .env; affects fleet queries and mock catalog)."""
    env = read_env_file()
    mode = data_mode_from_env_map(env)
    return {
        "mode": mode,
        "enable_mock_data": settings.ENABLE_MOCK_DATA,
        "hybrid_demo_enabled": (env.get("HYBRID_DEMO_ENABLED") or "").lower() in ("1", "true", "yes", "on"),
        "demo_live_providers": env.get("DEMO_LIVE_PROVIDERS") or "",
        "env_path": str(_repo_root() / ".env"),
        "fleet": _mock_fleet_snapshot(db),
    }


@router.patch("/platform-data-mode")
def patch_platform_data_mode(
    body: PlatformDataModeUpdate,
    db: Session = Depends(get_db),
    _: str = Depends(require_permission("platform:manage")),
):
    """Switch demo (mock catalog) vs live-only fleet; optionally refresh fleet in the database."""
    from app.core.cache import invalidate_operational_cache

    mode = body.mode.strip().lower()
    if mode not in ("demo", "live"):
        raise HTTPException(status_code=400, detail="mode must be demo or live")
    updates = env_updates_for_data_mode(mode)
    upsert_env_file(updates)
    _sync_process_env_for_mode(mode)
    fleet_result = None
    if body.apply_fleet:
        fleet_result = _run_fleet_script_for_mode(mode)
    invalidate_operational_cache()
    fleet_snapshot = _mock_fleet_snapshot(db)
    return {
        "mode": mode,
        "enable_mock_data": data_mode_from_env_map() == "demo",
        "fleet_apply": fleet_result,
        "fleet": fleet_snapshot,
        "message": (
            "Demo mode enables the mock catalog and hybrid demo providers in .env."
            if mode == "demo"
            else "Live mode disables mock data; fleet listing excludes simulated catalog backends."
        ),
    }


class RigettiDemoApplyBody(BaseModel):
    apply_fleet: bool = True


@router.post("/demo-profiles/rigetti-108q/apply")
def apply_rigetti_demo_profile(
    body: RigettiDemoApplyBody,
    db: Session = Depends(get_db),
    _: str = Depends(require_permission("platform:manage")),
):
    """Rigetti credible external demo: hybrid live QCS ISA only, mock off; optional fleet purge."""
    from app.core.cache import invalidate_operational_cache

    updates = env_updates_for_rigetti_credible_demo()
    upsert_env_file(updates)
    sync_process_env(updates)
    fleet_result = None
    if body.apply_fleet:
        fleet_result = apply_rigetti_credible_fleet(db)
    invalidate_operational_cache()
    backends = [r[0] for r in db.query(BackendModel.backend_id).all()]
    return {
        "profile": "rigetti_108q_credible",
        "env": updates,
        "fleet_apply": fleet_result,
        "backends": backends,
        "message": (
            "Rigetti-only credible demo: ENABLE_MOCK_DATA=false, live QCS ISA poll. "
            "Queue/jobs on Cepheus stay empty — QCS public OpenAPI limit."
        ),
    }
