#!/usr/bin/env python3
"""Flatten one mock/live adapter payload per provider and compare to payload_field_manifest."""
from __future__ import annotations

import argparse
import csv
import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, Iterable, Iterator, List, Set, Tuple

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.providers.payload_field_manifest import METRIC_VENDOR_PATHS, field_audit_rows  # noqa: E402


def flatten_paths(obj: Any, prefix: str = "") -> Iterator[Tuple[str, str]]:
    if isinstance(obj, dict):
        for key, val in obj.items():
            child = f"{prefix}.{key}" if prefix else str(key)
            yield from flatten_paths(val, child)
    elif isinstance(obj, list):
        if not obj:
            yield (prefix, "list")
        for idx, val in enumerate(obj[:3]):
            child = f"{prefix}[{idx}]"
            yield from flatten_paths(val, child)
        if len(obj) > 3:
            yield (f"{prefix}[*]", type(obj[0]).__name__ if obj else "list")
    elif obj is None:
        if prefix:
            yield (prefix, "null")
    else:
        if prefix:
            yield (prefix, type(obj).__name__)


def mapped_paths_index() -> Dict[str, Set[str]]:
    idx: Dict[str, Set[str]] = {}
    for row in field_audit_rows():
        prov = row["provider_id"]
        idx.setdefault(prov, set())
        if row.get("mapped_to"):
            idx[prov].add(row["raw_path"])
    return idx


def probe_adapter(provider: str, backend_id: str) -> Dict[str, Any]:
    os.environ["ENABLE_MOCK_DATA"] = "true"

    if provider == "ibm_quantum":
        from app.providers.ibm_adapter import IBMProviderAdapter

        ad = IBMProviderAdapter()
    elif provider == "rigetti_quantum":
        from app.providers.rigetti_adapter import RigettiProviderAdapter

        ad = RigettiProviderAdapter()
    elif provider == "ionq_quantum":
        from app.providers.ionq_adapter import IonQProviderAdapter

        ad = IonQProviderAdapter()
    elif provider == "cdac_quantum":
        from app.providers.onprem_adapter import OnPremiseProviderAdapter

        ad = OnPremiseProviderAdapter()
    else:
        raise ValueError(f"Unknown provider {provider}")

    ad.authenticate()
    props = ad.get_backend_properties(backend_id) or {}
    conn = ad.get_connectivity(backend_id) or []
    return {"properties": props, "connectivity": conn}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", type=Path, help="Write audit table to CSV path")
    parser.add_argument("--json", type=Path, help="Write audit table to JSON path")
    args = parser.parse_args()

    probes = {
        "ibm_quantum": "ibm_brisbane",
        "rigetti_quantum": "rigetti_aspen_m3",
        "ionq_quantum": "ionq_forte",
        "cdac_quantum": "cdac_qsim_param",
    }
    manifest_index = mapped_paths_index()
    rows: List[Dict[str, Any]] = []

    for provider, backend_id in probes.items():
        try:
            payload = probe_adapter(provider, backend_id)
        except Exception as exc:
            print(f"{provider}: probe failed: {exc}", file=sys.stderr)
            continue
        paths = {p for p, _ in flatten_paths(payload)}
        for path, typ in sorted(flatten_paths(payload)):
            norm = path.replace("[0]", "[*]").replace("[1]", "[*]").replace("[2]", "[*]")
            mapped = None
            for metric_id, vendor_paths in (METRIC_VENDOR_PATHS.get(provider) or {}).items():
                for vp in vendor_paths:
                    if vp.split()[0] in path or norm.endswith(vp.split(".")[-1].replace("[]", "")):
                        mapped = metric_id
                        break
            rows.append(
                {
                    "provider": provider,
                    "backend_id": backend_id,
                    "raw_path": path,
                    "value_type": typ,
                    "mapped_to": mapped,
                    "in_manifest": path in manifest_index.get(provider, set()),
                }
            )

    if args.json:
        args.json.write_text(json.dumps(rows, indent=2), encoding="utf-8")
    if args.csv:
        with args.csv.open("w", encoding="utf-8", newline="") as fh:
            writer = csv.DictWriter(
                fh,
                fieldnames=["provider", "backend_id", "raw_path", "value_type", "mapped_to", "in_manifest"],
            )
            writer.writeheader()
            writer.writerows(rows)
    if not args.csv and not args.json:
        print("provider | raw_path | mapped_to | in_manifest")
        for r in rows[:200]:
            print(f"{r['provider']} | {r['raw_path']} | {r['mapped_to']} | {r['in_manifest']}")
        if len(rows) > 200:
            print(f"... {len(rows) - 200} more rows (use --csv)")
    print(f"Audit complete: {len(rows)} flattened paths", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())