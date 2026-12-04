"""Whether a stored coupling graph can host a circuit. No invented edges."""
from __future__ import annotations

from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

_TWO_QUBIT_GATES = frozenset({
    "cx", "cz", "ecr", "swap", "iswap", "cy", "ch",
    "rxx", "ryy", "rzz", "crx", "cry", "crz", "xx", "zz",
})


def two_qubit_gate_count(operation_counts: Optional[Dict[str, Any]]) -> int:
    total = 0
    for name, count in (operation_counts or {}).items():
        if str(name).lower() in _TWO_QUBIT_GATES:
            try:
                total += int(count)
            except (TypeError, ValueError):
                continue
    return total


def _pairs(edges: Iterable[Any]) -> List[Tuple[int, int]]:
    out: List[Tuple[int, int]] = []
    for edge in edges or []:
        if isinstance(edge, dict):
            a = edge.get("source_qubit", edge.get("qubit_1"))
            b = edge.get("target_qubit", edge.get("qubit_2"))
        elif isinstance(edge, (list, tuple)) and len(edge) >= 2:
            a, b = edge[0], edge[1]
        else:
            continue
        try:
            out.append((int(a), int(b)))
        except (TypeError, ValueError):
            continue
    return out


def largest_component(qubit_count: int, edges: Sequence[Any]) -> int:
    n = max(int(qubit_count or 0), 0)
    parent = list(range(n))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for a, b in _pairs(edges):
        if a < 0 or b < 0 or a >= n or b >= n or a == b:
            continue
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra
    if n == 0:
        return 0
    sizes: Dict[int, int] = {}
    for i in range(n):
        root = find(i)
        sizes[root] = sizes.get(root, 0) + 1
    return max(sizes.values())


def coupling_block_reason(
    *,
    n_qubits: Optional[int],
    n_two_qubit_gates: int,
    qubit_count: Optional[int],
    topology_type: Optional[str],
    edges: Sequence[Any],
) -> Optional[str]:
    """None means the stored graph does not block placement.

    A missing map is a block when the circuit uses two-qubit gates.
    All-to-all is the only topology that does not need stored edges.
    """
    if not n_qubits or n_two_qubit_gates <= 0:
        return None
    if (topology_type or "").lower().replace("-", "_") == "all_to_all":
        return None
    pairs = _pairs(edges)
    if not pairs:
        return "Two-qubit gates requested and no coupling map is stored"
    span = largest_component(int(qubit_count or 0), pairs)
    if span < n_qubits:
        return f"Largest connected component has {span} qubits; circuit width is {n_qubits}"
    return None
