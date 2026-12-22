import logging
import os
import random
import datetime
from typing import List, Dict, Any, Optional

from app.core.metric_bounds import clamp_positive_time_us, clamp_probability

from app.core.timeutil import utcnow

logger = logging.getLogger(__name__)


def _jitter_rate(base: float, spread: float = 0.12) -> float:
    """Multiplicative spread for error probabilities — never negative."""
    if base <= 0:
        return clamp_probability(random.uniform(1e-5, 5e-4)) or 0.0
    return clamp_probability(base * random.uniform(1.0 - spread, 1.0 + spread)) or 0.0


def _jitter_coherence_us(base: float, spread: float = 0.08) -> float:
    """T1/T2 in µs — stay strictly positive."""
    if base <= 0:
        return clamp_positive_time_us(random.uniform(1.0, 50.0)) or 1.0
    raw = base * random.uniform(1.0 - spread, 1.0 + spread)
    floor = max(0.01, base * 0.05)
    return clamp_positive_time_us(max(floor, raw)) or floor

# ==============================================================================
# CENTRALIZED MOCK QUANTUM HARDWARE DATA STORE
# Single Source of Truth for all 4 Quantum Computing Hardware Platforms:
# 1. IBM Quantum (ibm_brisbane - 127 Qubits, Superconducting Heavy-Hex)
# 2. Rigetti Computing (rigetti_aspen_m3 - 80 Qubits, Octagonal Ring Transmon)
# 3. IonQ (ionq_forte - 36 Qubits, Trapped-Ion All-to-All Optical Trap)
# 4. C-DAC Platform (cdac_qsim_param - 64 Qubits, PARAM HPC Quantum Simulator)
# ==============================================================================

MOCK_HARDWARE_BACKENDS: Dict[str, Dict[str, Any]] = {
    "ibm_brisbane": {
        "backend_id": "ibm_brisbane",
        "provider_id": "ibm_quantum",
        "backend_name": "IBM Brisbane (127Q)",
        "backend_type": "hardware",
        "qpu_modality": "superconducting",
        "topology_type": "heavy_hex",
        "qubit_count": 127,
        "operational_status": "ONLINE",
        "status_message": "Operational Eagle r3 Heavy-Hex QPU",
        "configuration_version": "2.4.1",
        "quantum_volume": 512,
        "clops": 2600,
        "basis_gates": ["ecr", "id", "rz", "sx", "x"],
        "modality_extensions": {
            "processor_architecture": "Eagle r3 Heavy-Hexagonal Planar Lattice",
            "cryogenic_mxc_temp": "12.4 mK",
            "control_type": "All-Microwave Cross-Resonance (CR)",
            "readout_multiplexing_ghz": "7.0 - 7.5 GHz",
            "native_2q_gate": "Echoed Cross-Resonance (ECR)"
        },
        "base_metrics": {
            "avg_t1_us": 235.0,
            "avg_t2_us": 250.0,
            "readout_error": 0.014,
            "gate_error_1q": 0.0002,
            "gate_error_2q": 0.0085,
            "qubit_freq_base": 4.80,
            "qubit_freq_step": 0.008,
            "anharmonicity": -0.34,
            "readout_length_ns": 680.0,
            "fridge_temp_mK": 12.4
        }
    },

    "rigetti_aspen_m3": {
        "backend_id": "rigetti_aspen_m3",
        "provider_id": "rigetti_quantum",
        "backend_name": "Rigetti Aspen-M-3 (80Q)",
        "backend_type": "hardware",
        "qpu_modality": "superconducting",
        "topology_type": "octagonal_ring",
        "qubit_count": 80,
        "operational_status": "ONLINE",
        "status_message": "Operational Dual-Octagon Transmon QPU",
        "configuration_version": "2.1.0",
        "quantum_volume": 32,
        "clops": 1600,
        "basis_gates": ["rx", "rz", "cz", "xy"],
        "modality_extensions": {
            "processor_architecture": "8-Qubit Octagonal Ring Tiles",
            "cryogenic_mxc_temp": "14.2 mK",
            "control_type": "Fast DC Flux Bias Tuning Lines",
            "coupling_type": "Capacitive / Inductive Ring Couplers",
            "native_2q_gate": "Parametric Controlled-Z (CZ)"
        },
        "base_metrics": {
            "avg_t1_us": 46.0,
            "avg_t2_us": 39.0,
            "readout_error": 0.026,
            "gate_error_1q": 0.0012,
            "gate_error_2q": 0.0145,
            "qubit_freq_base": 4.10,
            "qubit_freq_step": 0.015,
            "anharmonicity": -0.22,
            "readout_length_ns": 850.0,
            "fridge_temp_mK": 14.2
        }
    },

    "ionq_forte": {
        "backend_id": "ionq_forte",
        "provider_id": "ionq_quantum",
        "backend_name": "IonQ Forte (36Q)",
        "backend_type": "hardware",
        "qpu_modality": "trapped_ion",
        "topology_type": "all_to_all",
        "qubit_count": 36,
        "operational_status": "ONLINE",
        "status_message": "Operational Trapped-Ion QPU (#AQ 35)",
        "configuration_version": "3.1.0",
        "quantum_volume": 2048,
        "clops": 900,
        "basis_gates": ["gpi", "gpi2", "ms", "rz"],
        "modality_extensions": {
            "trap_technology": "Linear RF Paul Trap with Ultra-High Vacuum",
            "vacuum_pressure_torr": "2.4 × 10⁻¹¹ Torr",
            "ion_species": "Ytterbium-171 (171Yb+) Atomic Hyperfine States",
            "optical_addressing": "Individual 355nm Pulsed Raman Laser Beams",
            "motional_mode_freq_mhz": "2.85 MHz Center-of-Mass (COM)",
            "native_2q_gate": "Mølmer–Sørensen (MS)"
        },
        "base_metrics": {
            "avg_t1_us": 10000000.0, # 10.0 Seconds
            "avg_t2_us": 2500000.0,  # 2.5 Seconds
            "readout_error": 0.0035,
            "gate_error_1q": 0.0004,
            "gate_error_2q": 0.0050,
            "qubit_freq_base": 12.642821, # GHz hyperfine splitting
            "qubit_freq_step": 0.00001,
            "anharmonicity": 0.0,
            "readout_length_ns": 150.0,
            "fridge_temp_mK": 295000.0 # Room Temp Vacuum Chamber (295 K)
        }
    },

    "cdac_qsim_param": {
        "backend_id": "cdac_qsim_param",
        "provider_id": "cdac_quantum",
        "backend_name": "C-DAC PARAM QSim-64",
        "backend_type": "simulator",
        "qpu_modality": "simulator",
        "topology_type": "all_to_all",
        "qubit_count": 64,
        "operational_status": "ONLINE",
        "status_message": "C-DAC High-Performance Quantum Simulator Cluster",
        "configuration_version": "3.0.0-cdac",
        "quantum_volume": 4096,
        "clops": 15000,
        "benchmark_provenance": "demonstration_fixture",
        "basis_gates": ["u1", "u2", "u3", "cx", "cz", "swap", "id"],
        "modality_extensions": {
            "supercomputing_cluster": "PARAM Siddhi-AI / PARAM Brahma HPC",
            "acceleration_stack": "MPI Distributed Ranks + OpenMP + NVIDIA CUDA Quantum",
            "simulation_architecture": "Distributed Statevector & Tensor Network Evaluator",
            "memory_scaling": "2ᴺ × 16 Bytes (Exact Analytical Simulation)"
        },
        "base_metrics": {
            "avg_t1_us": 300.0,
            "avg_t2_us": 300.0,
            "readout_error": 0.0001,
            "gate_error_1q": 0.00001,
            "gate_error_2q": 0.0001,
            "qubit_freq_base": 5.00,
            "qubit_freq_step": 0.005,
            "anharmonicity": -0.30,
            "readout_length_ns": 100.0,
            "fridge_temp_mK": 293000.0 # Server room ambient
        }
    }
}

# ==============================================================================
# ACCESSOR & GENERATOR FUNCTIONS
# ==============================================================================

def get_all_mock_backends() -> List[Dict[str, Any]]:
    """Returns the list of 4 standardized backend definitions."""
    return list(MOCK_HARDWARE_BACKENDS.values())

def get_mock_backend(backend_id: str) -> Optional[Dict[str, Any]]:
    """Returns metadata for a specific backend by identifier."""
    return MOCK_HARDWARE_BACKENDS.get(backend_id)

def get_mock_backend_status(backend_id: str) -> Dict[str, Any]:
    """Generates dynamic live operational status and queue latency."""
    b = MOCK_HARDWARE_BACKENDS.get(backend_id)
    if not b:
        return {
            "backend_id": backend_id,
            "operational": True,
            "pending_jobs": 0,
            "status_message": "Operational",
            "estimated_wait_time": 0,
            "timestamp": utcnow().isoformat()
        }
    
    pending = random.randint(1, 12)
    wait_time = pending * random.uniform(5.0, 15.0)
    return {
        "backend_id": backend_id,
        "operational": True,
        "pending_jobs": pending,
        "status_message": b["status_message"],
        "estimated_wait_time": int(wait_time),
        "timestamp": utcnow().isoformat()
    }

_MOCK_SEEDED = False


def get_mock_backend_properties(backend_id: str) -> Dict[str, Any]:
    """Generates physical qubit coherence times, gate fidelities, and environmental metrics."""
    global _MOCK_SEEDED
    seed_raw = os.environ.get("DEMO_MOCK_RANDOM_SEED")
    if seed_raw and not _MOCK_SEEDED:  # seed once; reseeding every call froze all mock values
        try:
            random.seed(int(seed_raw))
            _MOCK_SEEDED = True
        except ValueError:
            logger.warning("DEMO_MOCK_RANDOM_SEED is not an integer; ignoring")
    b = MOCK_HARDWARE_BACKENDS.get(backend_id, MOCK_HARDWARE_BACKENDS["ibm_brisbane"])
    metrics = b["base_metrics"]
    n_qubits = b["qubit_count"]
    
    now = utcnow()
    cal_timestamp = (now - datetime.timedelta(hours=random.uniform(0.8, 3.5))).isoformat()

    qubits = []
    for i in range(n_qubits):
        t1_val = _jitter_coherence_us(metrics["avg_t1_us"])
        t2_val = _jitter_coherence_us(metrics["avg_t2_us"])

        # Inject controlled outlier for drift demo if IBM
        if backend_id == "ibm_brisbane" and i in [14, 42]:
            t1_val = clamp_positive_time_us(random.uniform(36.0, 38.0) if i == 14 else random.uniform(41.0, 48.0)) or 36.0
            # q14 is the demo fault: always under the 30 µs T2 floor, so alert screens have one real case.
            t2_val = clamp_positive_time_us(random.uniform(23.0, 26.0) if i == 14 else random.uniform(32.0, 42.0)) or 25.0

        qubits.append({
            "qubit_index": i,
            "t1": t1_val,
            "t2": t2_val,
            "frequency": metrics["qubit_freq_base"] + (i * metrics["qubit_freq_step"]),
            "readout_error": _jitter_rate(metrics["readout_error"]),
            "prob_meas0_prep1": _jitter_rate(0.01, spread=0.25),
            "prob_meas1_prep0": _jitter_rate(0.01, spread=0.25),
            "anharmonicity": metrics["anharmonicity"],
            "readout_length": metrics["readout_length_ns"]
        })
        
    # Real vendors name gates by their native operation (ecr, ms, cz), not by index.
    basis = b["basis_gates"]
    one_q = next((g for g in ("sx", "gpi", "rx", "u3") if g in basis), "sx")
    two_q = next((g for g in ("ecr", "ms", "cz", "cx") if g in basis), "cz")

    gates = []
    for i in range(n_qubits):
        gates.append({
            "gate_name": one_q,
            "gate_type": "1q",
            "qubits": [i],
            "error_rate": _jitter_rate(metrics["gate_error_1q"]),
            "gate_length": 35.0
        })

    edges = get_mock_connectivity(backend_id)
    for e in edges:
        q1, q2 = e["qubits"]
        gates.append({
            "gate_name": two_q,
            "gate_type": "2q",
            "qubits": [q1, q2],
            "error_rate": _jitter_rate(metrics["gate_error_2q"]),
            "gate_length": 220.0
        })

    return {
        "backend_id": backend_id,
        "calibration_timestamp": cal_timestamp,
        "qubits": qubits,
        "gates": gates,
        "general_properties": {
            "fridge_temperature_mK": metrics["fridge_temp_mK"],
            "firmware_version": b["configuration_version"]
        }
    }

def _eagle_heavy_hex() -> List[tuple]:
    """IBM 127-qubit heavy-hex: seven rows joined by 24 bridge qubits, 144 couplers."""
    rows = [range(0, 14), range(18, 33), range(37, 52), range(56, 71), range(75, 90), range(94, 109), range(113, 127)]
    pairs = [(q, q + 1) for row in rows for q in row[:-1]]
    for gap in range(6):
        first_bridge = rows[gap][-1] + 1
        offset = 0 if gap % 2 == 0 else 2
        for k in range(4):
            bridge = first_bridge + k
            top = rows[gap][offset + 4 * k]
            # The last row is one qubit shorter and starts one position to the right.
            bottom = rows[gap + 1][offset + 4 * k - (1 if gap == 5 else 0)]
            pairs += [(top, bridge), (bridge, bottom)]
    return pairs


def get_mock_connectivity(backend_id: str) -> List[Dict[str, Any]]:
    """Generates physical lattice coupling topology edges."""
    b = MOCK_HARDWARE_BACKENDS.get(backend_id, MOCK_HARDWARE_BACKENDS["ibm_brisbane"])
    n_qubits = b["qubit_count"]
    topology = b["topology_type"]
    edges = []

    if topology == "heavy_hex" and n_qubits == 127:
        edges = [{"edge_id": f"{backend_id}_e_{a}_{b}", "qubits": [a, b], "directed": False} for a, b in _eagle_heavy_hex()]

    elif topology == "heavy_hex":
        for i in range(n_qubits - 1):
            if i % 3 != 0 or i + 2 >= n_qubits:
                edges.append({"edge_id": f"{backend_id}_e_{i}_{i+1}", "qubits": [i, i+1], "directed": False})
            if i + 4 < n_qubits and i % 5 == 0:
                edges.append({"edge_id": f"{backend_id}_e_{i}_{i+4}", "qubits": [i, i+4], "directed": False})

    elif topology == "octagonal_ring":
        for ring in range(n_qubits // 8):
            offset = ring * 8
            for i in range(8):
                q1 = offset + i
                q2 = offset + ((i + 1) % 8)
                edges.append({"edge_id": f"{backend_id}_e_{q1}_{q2}", "qubits": [q1, q2], "directed": False})

    elif topology == "all_to_all":
        # Simulators: logical all-to-all — materializing N² edges is misleading in the UI.
        if b.get("backend_type") == "simulator":
            return []
        # Trapped-ion demo: partial represented coupling (not full N²).
        for i in range(n_qubits):
            for j in range(i + 1, min(i + 5, n_qubits)):
                edges.append({"edge_id": f"{backend_id}_e_{i}_{j}", "qubits": [i, j], "directed": False})

    return edges

def get_mock_jobs(backend_id: str, limit: int = 15) -> List[Dict[str, Any]]:
    """Generates quantum execution jobs and circuit run logs."""
    now = utcnow()
    jobs = []
    statuses = ["COMPLETED", "COMPLETED", "COMPLETED", "RUNNING", "QUEUED", "FAILED", "CANCELLED"]
    failure_samples = [
        "Job execution failed: runtime error during shot assembly",
        "Transpilation failed: invalid instruction on basis gate u3",
        "Queue capacity exceeded — fair-share throttle",
        "Device offline for scheduled calibration maintenance",
        "Connection timeout to upstream QPU control plane",
        "Invalid credentials / IAM token expired",
    ]

    for i in range(limit):
        st = statuses[i % len(statuses)]
        # Open jobs are minutes old; finished ones are spread over the past week.
        age_min = i * 12 if st in ("RUNNING", "QUEUED") else i * 660 + random.randint(0, 2000)
        sub_time = now - datetime.timedelta(minutes=age_min + random.randint(1, 8))
        failed = st in ("FAILED", "CANCELLED", "ERROR")
        started = sub_time + datetime.timedelta(seconds=random.randint(3, 15)) if st in ("COMPLETED", "RUNNING") else None
        runtime = round(random.uniform(2.5, 40.0), 2) if st == "COMPLETED" else None
        completed = started + datetime.timedelta(seconds=runtime) if started is not None and runtime is not None else None
        jobs.append({
            "job_id": f"job_{backend_id.split('_')[0]}_{random.randint(100000, 999999)}",
            "backend_id": backend_id,
            "status": st,
            "submitted_at": sub_time.isoformat(),
            "started_at": started.isoformat() if started is not None else None,
            "completed_at": completed.isoformat() if completed is not None else None,
            "created_at": sub_time.isoformat(),
            "runtime": runtime,
            "failure_reason": (
                "Cancelled by user" if st == "CANCELLED"
                else failure_samples[(i // len(statuses)) % len(failure_samples)] if failed else None
            ),
            "calibration_identifier": f"cal_{backend_id}_{now.strftime('%Y%m%d')}",
            "tags": {
                "source": "simulated",
                "user": ("demo.researcher", "demo.student", "demo.faculty")[i % 3],
                "project": ("chemistry", "optimisation")[i % 2],
                "labels": ["runtime_eval", "benchmark"] if i % 2 == 0 else ["qaoa", "production"],
                "shots": 1024 + (i * 256) % 4096,
                "circuit_depth": 8 + i,
                "n_two_qubit_gates": 3 + (i % 10),
                "initial_layout": list(range(min(8, 4 + (i % 4)))),
            }
        })
    return jobs
