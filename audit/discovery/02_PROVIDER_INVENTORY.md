# 02 — Provider inventory

Evidence: `app/providers/*.py`, `app/providers/catalog.py`, `app/discovery/hardware_discovery.py`, local DB aggregates. No live HTTP capture in this session. No secret values.

## Live adapters

### IBM Quantum Platform — `ibm_quantum`

- Class `IBMProviderAdapter` (`app/providers/ibm_adapter.py`).
- Auth env: `IBM_QUANTUM_TOKEN`. IAM `POST https://iam.cloud.ibm.com/identity/token`, then regional `https://{region}.quantum-computing.cloud.ibm.com` backends, configuration, status, properties. Legacy `loginWithToken` sets non-cloud mode and does **not** enable the REST property path.
- `settings.IBM_QUANTUM_URL` is unused by this adapter.
- Modality hardcoded `superconducting`. Topology label `heavy_hex` if a coupling map exists.
- T1/T2/frequency/readout/anharmonicity/readout_length/gate_error/gate_length copied with `_opt_float` only. No seconds-to-microseconds conversion.
- If `last_update_date` is missing, calibration time becomes `utcnow().isoformat()` (`ibm_adapter.py` around the properties parse).
- Jobs: empty list when authenticated.
- Local DB: `ibm_brisbane` is `simulated:ibm_quantum`. Gate durations 35 ns and 220 ns match `app/core/mock_data.py`, not a captured IBM properties document.
- SDK: urllib, not an imported Qiskit package, despite README wording.

### Rigetti QCS — `rigetti_quantum`

- Class `RigettiProviderAdapter`. Public ISA `GET {RIGETTI_QCS_API_BASE}/quantumProcessors/{id}/instructionSetArchitecture`. Default base `https://api.qcs.rigetti.com/v1`. Default processor id `Cepheus-1-108Q`.
- T1/T2: `float(value) * 1e6` when benchmark name is `FreeInversionRecovery` / characteristic `T1`, or `FreeInductionDecay` / `T2`. Test `test_tc09_t1_seconds_to_microseconds` expects 3.2e-5 s → 32 µs.
- Readout error `max(0, 1 - fRO)`. Two-qubit error `max(0, 1 - fidelity)` for characteristics `fcz`, `f2q`, `fidelity`.
- `fRB` stored as `gate_fidelity_1q` when `usable_benchmark_value` passes (rejects dead benchmarks such as value 0.5 with error 1.0).
- Queue and jobs are explicitly absent. Status text in current code: queue not in OpenAPI. `operational_status_for_isa` returns ONLINE only when node set is complete (Cepheus expects 108 if ISA name starts with `Cepheus`).
- `parse_isa_properties` does **not** emit `calibration_timestamp`.
- Local DB row is `live:rigetti_quantum`, qubit_count 107, operational_status ONLINE, status message `ISA catalog reachable; job queue is not published on this OpenAPI`. That message is **not** the current `operational_status_for_isa` string. Stored status can disagree with today's validator. Gate rows named `rx` have null error and null duration (1000 rows). Frequency null. T1 min 0.49 µs, max 74.54 µs.
- Lineage: live, replay (stale cache), stub, or simulated.

### IonQ Cloud — `ionq_quantum`

- `GET {IONQ_API_BASE}/backends` default `https://api.ionq.co/v0.3`. Header `Authorization: apiKey …`.
- Modality `trapped_ion`, topology `all_to_all`.
- Live properties do not fill qubits. Manifest paths under characterization are not implemented in the adapter (`payload_field_manifest.py` marks them as “when API returns”).
- Live `pending_jobs` is integer 0, which is a value, not “unknown”.
- `authenticate()` can return true when live is disabled, while `is_authenticated` stays false.
- Local DB `ionq_forte` is simulated. T1 about 9–11 seconds if the stored unit is µs (values ~1e7). That scale matches the trapped-ion display path, and it is still mock telemetry.

### C-DAC on-prem — `cdac_quantum`

- `OnPremiseProviderAdapter` probes `ONPREM_QPU_URL` (`/health`, `/backends`, `/api/backends`). No bearer header in the adapter despite an optional token field.
- Mock id `cdac_qsim_param`, backend_type simulator. Local DB source `simulated:cdac_quantum`.
- Comment in adapter: do not invent PARAM QSim when mock is off.
- Threshold alias: modality `on_prem` normalizes to **superconducting** floors unless `backend_type` is simulator (`modality_thresholds.py`).

## Stubs (no poll)

`aws_braket`, `azure_quantum`, `google_quantum`, `quantinuum`, `iqm_quantum`, `quera_quantum`, `pasqal`, `dwave`, `qbraid`, `oxford_qcs`, `xanadu`, `aqt`, `custom_integration`, `facility_env`.

`facility_env` is a credential slot. Facility readings use a separate ingest path, not this stub.

## Hardcoded backend names

`ibm_brisbane`, `rigetti_aspen_m3` (mock only; live discover does not fall back to Aspen), `ionq_forte`, `cdac_qsim_param`, processor ids `Cepheus-1-108Q` and `Aspen-M-3` (name map only).

## Capability registry versus adapters

`app/metrics/capabilities.py` lists queue, jobs, and calibration for Rigetti and IonQ. Adapter code does not supply those on the live path. Coverage UI that trusts `PROVIDER_METRICS` will mark metrics as vendor-exposed when the adapter returns nothing. `payload_field_manifest.pipeline_stage` then reports `exposed_not_ingested` rather than `not_exposed_by_vendor`.
