# Release verdict

**NOT_READY**

Verified in this pass:

- Explicit time and frequency conversion, including signed anharmonicity.
- Missing IBM calibration date stays null.
- Missing measurement timestamp stays null on newly normalized rows.
- Missing IonQ and IBM queue fields stay null. A fleet with no reported queue is null rather than 0.
- Live capability sets no longer advertise IonQ or C-DAC metrics, or Rigetti queue, jobs, calibration time, or gate duration.
- A Cepheus ISA with nodes 0–106 is not rejected as incomplete. Catalog reachability is not ONLINE.
- F_limit was not replaced. The Markovian idle formula is computed separately.
- Placement probability does not increase with shots.
- Missing gate duration is not replaced with 50 ns or 60 ns.
- UNKNOWN is not health score 0.
- Compare infidelity chart has no fixed 0.0025 cap.
- Live fleet percentage skips `data_lineage` simulated.
- IonQ v0.3 characterization stays backend-scoped. Timing documented as seconds converts to µs or ns. Per-qubit rows are not invented.
- A coupling map does not become heavy-hex. A missing IBM queue length stays null.
- Same-qubit frequency change is separate from cross-qubit deviation.
- Anomaly responses label the EWMA screen as uncalibrated and count omitted backends, hits, and watch rows.
- Unknown queue depth sorts after reported depths.
- OpenAPI coherence and operator report export see the backends table.

Not verified:

- Live provider payloads.
- Browser rendering.
- The full test suite.
- Historical database migration.
- Device-specific thresholds.
- Statistical calibration of the anomaly detector.
- Job listing for any provider.

Later the same day: 40 contract tests, 6 OpenAPI/RBAC tests, 49 previously slow catalog and governance tests, and 4 queue display tests passed. The full `tests/` tree was not run as one process. That is not a production certification.
