"""Upsert keys in repo-root .env without destroying other lines."""
from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Dict, Iterable, Tuple

_REPO_ROOT = Path(__file__).resolve().parents[2]
_ENV_PATH = _REPO_ROOT / ".env"


def env_file_path() -> Path:
    return _ENV_PATH


def read_env_file(path: Path | None = None) -> Dict[str, str]:
    p = path or _ENV_PATH
    if not p.is_file():
        return {}
    out: Dict[str, str] = {}
    for raw in p.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        m = re.match(r"^([A-Za-z_][A-Za-z0-9_]*)=(.*)$", line)
        if m:
            key, val = m.group(1), m.group(2).strip()
            if (val.startswith('"') and val.endswith('"')) or (val.startswith("'") and val.endswith("'")):
                val = val[1:-1]
            out[key] = val
    return out


def upsert_env_file(updates: Dict[str, str], path: Path | None = None) -> None:
    """Merge updates into .env; create file if missing."""
    p = path or _ENV_PATH
    existing = read_env_file(p) if p.is_file() else {}
    merged = {**existing, **updates}
    keys_order: list[str] = []
    if p.is_file():
        for raw in p.read_text(encoding="utf-8", errors="replace").splitlines():
            m = re.match(r"^([A-Za-z_][A-Za-z0-9_]*)=", raw.strip())
            if m and m.group(1) not in keys_order:
                keys_order.append(m.group(1))
    for k in updates:
        if k not in keys_order:
            keys_order.append(k)
    lines: list[str] = []
    for k in keys_order:
        if k not in merged:
            continue
        v = merged[k]
        if re.search(r"[\s#\"']", v):
            v = f'"{v.replace(chr(34), chr(92) + chr(34))}"'
        lines.append(f"{k}={v}")
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text("\n".join(lines) + "\n", encoding="utf-8")


def data_mode_from_env_map(env: Dict[str, str] | None = None) -> str:
    env = env if env is not None else read_env_file()
    mock = (env.get("ENABLE_MOCK_DATA") or os.getenv("ENABLE_MOCK_DATA", "false")).lower() in (
        "1",
        "true",
        "yes",
        "on",
    )
    return "demo" if mock else "live"


def env_updates_for_rigetti_credible_demo() -> Dict[str, str]:
    """Rigetti-forward credible demo: live QCS ISA only, no mock catalog peers."""
    return {
        "ENABLE_MOCK_DATA": "false",
        "HYBRID_DEMO_ENABLED": "true",
        "DEMO_LIVE_PROVIDERS": "rigetti_quantum",
        "COLLECTION_SCHEDULER_ENABLED": "true",
        "BOOTSTRAP_DISCOVERY_ON_EMPTY": "true",
        "RIGETTI_ISA_CACHE_SECONDS": "45",
        "DEPLOYMENT_PROFILE": "LOCAL_LAB",
    }


def sync_process_env(updates: Dict[str, str]) -> None:
    for key, val in updates.items():
        os.environ[key] = val


def env_updates_for_data_mode(mode: str) -> Dict[str, str]:
    mode = (mode or "live").strip().lower()
    if mode == "demo":
        return {
            "ENABLE_MOCK_DATA": "true",
            "HYBRID_DEMO_ENABLED": "true",
            "DEMO_LIVE_PROVIDERS": "rigetti_quantum",
            "DEPLOYMENT_PROFILE": "LOCAL_LAB",
        }
    return {
        "ENABLE_MOCK_DATA": "false",
        "HYBRID_DEMO_ENABLED": "false",
        "DEMO_LIVE_PROVIDERS": "",
        "DEPLOYMENT_PROFILE": "LOCAL_LAB",
    }