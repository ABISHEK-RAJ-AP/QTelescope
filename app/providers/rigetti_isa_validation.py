"""Rigetti QCS ISA validation — Bengaluru / live-ingest contract (no invented metrics)."""
from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional, Set, Tuple

logger = logging.getLogger("rigetti_isa_validation")

CEPHEUS_PROCESSOR = "Cepheus-1-108Q"
CEPHEUS_EXPECTED_NODES = 108
CEPHEUS_QUBITS_PER_CHIPLET = 9
CEPHEUS_EXPECTED_CHIPLETS = 12
ALLOWED_NATIVE_GATES = frozenset({"rx", "ry", "rz", "cz"})
DISALLOWED_NATIVE_GATES = frozenset({"fsim", "iswap", "cnot", "cx", "ecr"})


def chiplet_index(node_id: int) -> int:
    """Cepheus layout: 12 modules × 9 qubits (ids 0–107)."""
    return node_id // CEPHEUS_QUBITS_PER_CHIPLET


def is_inter_module_edge(q0: int, q1: int) -> bool:
    return chiplet_index(q0) != chiplet_index(q1)


def usable_benchmark_value(value: Any, error: Any) -> bool:
    """Dead calibration rows (f=0.5, error=1.0) must not become gate/coherence metrics."""
    if value is None:
        return False
    try:
        v = float(value)
        e = float(error) if error is not None else 0.0
    except (TypeError, ValueError):
        return False
    if e >= 1.0:
        return False
    if abs(v - 0.5) < 1e-12 and e >= 0.99:
        return False
    return True


def analyze_architecture(isa: Dict[str, Any], *, expected_nodes: Optional[int] = None) -> Dict[str, Any]:
    nodes = (isa.get("architecture") or {}).get("nodes") or []
    node_ids = sorted({n["node_id"] for n in nodes if "node_id" in n})
    present: Set[int] = set(node_ids)
    expected = expected_nodes if expected_nodes is not None else (
        CEPHEUS_EXPECTED_NODES if (isa.get("name") or "").startswith("Cepheus") else None
    )
    missing: List[int] = []
    if expected is not None and expected > 0:
        missing = [i for i in range(expected) if i not in present]
    edges = (isa.get("architecture") or {}).get("edges") or []
    edge_pairs: List[Tuple[int, int]] = []
    for e in edges:
        nids = e.get("node_ids") or []
        if len(nids) >= 2:
            edge_pairs.append((int(nids[0]), int(nids[1])))
    inter = sum(1 for a, b in edge_pairs if is_inter_module_edge(a, b))
    intra = len(edge_pairs) - inter
    chiplet_assignments = {nid: chiplet_index(nid) for nid in node_ids}
    chiplets_seen = len(set(chiplet_assignments.values()))
    # Homepage lists 107 qubits; the product name is still the 108-qubit architecture.
    # Only the absent final nominal id is that published count. An interior hole stays incomplete.
    published_variant = (
        expected == CEPHEUS_EXPECTED_NODES
        and len(present) == 107
        and missing == [CEPHEUS_EXPECTED_NODES - 1]
    )
    complete = expected is None or (len(present) == expected and not missing) or published_variant
    return {
        "node_count": len(present),
        "node_ids": node_ids,
        "expected_nodes": expected,
        "nominal_nodes": expected,
        "missing_node_ids": missing,
        "published_node_variant": published_variant,
        "topology_complete": complete,
        "edge_count": len(edge_pairs),
        "intra_module_edges": intra,
        "inter_module_edges": inter,
        "chiplet_count": chiplets_seen,
        "chiplet_assignments": chiplet_assignments,
    }


def validate_native_gates(isa: Dict[str, Any]) -> Dict[str, Any]:
    names = {str(i.get("name") or "").lower() for i in (isa.get("instructions") or []) if i.get("name")}
    unexpected = sorted(
        n for n in names
        if n in DISALLOWED_NATIVE_GATES or (n and n not in ALLOWED_NATIVE_GATES)
    )
    for gate in unexpected:
        logger.warning("ISA native gate %r is not in allowed set %s", gate, sorted(ALLOWED_NATIVE_GATES))
    allowed_present = sorted(names & ALLOWED_NATIVE_GATES)
    return {
        "declared_gates": sorted(names),
        "allowed_native_gates": sorted(ALLOWED_NATIVE_GATES),
        "unexpected_native_gates": unexpected,
        "native_gates_ok": not unexpected,
    }


def operational_status_for_isa(
    arch: Dict[str, Any],
    *,
    isa_stale: bool = False,
) -> Tuple[str, str]:
    """ISA reachability is not job acceptance. Never ONLINE from the catalog alone."""
    n = int(arch.get("node_count") or 0)
    if n == 0:
        return "UNKNOWN", "ISA has zero nodes — not ONLINE"
    if not arch.get("topology_complete", True):
        missing = arch.get("missing_node_ids") or []
        return (
            "UNKNOWN",
            f"Incomplete ISA: {n} nodes, missing {missing[:8]}{'…' if len(missing) > 8 else ''}",
        )
    nominal = arch.get("nominal_nodes") or arch.get("expected_nodes")
    msg = (
        f"ISA catalog reachable; job acceptance is not published on this API. Reported nodes: {n}."
    )
    if nominal and int(nominal) != n:
        msg += f" Nominal architecture: {nominal}."
    if arch.get("published_node_variant"):
        msg += " Reported count matches the public 107-qubit listing."
    if isa_stale:
        msg = "Serving stale ISA cache. " + msg
    return "UNKNOWN", msg


def processor_family_label(isa: Dict[str, Any], proc_id: str) -> str:
    """Record vendor family as-is (Ankaa vs Cepheus) — do not rewrite."""
    fam = (isa.get("family") or isa.get("processorFamily") or "").strip()
    if fam:
        return fam
    name = (isa.get("name") or proc_id or "").strip()
    if "ankaa" in name.lower():
        return "Ankaa"
    if "cepheus" in name.lower():
        return "Cepheus"
    return name or proc_id