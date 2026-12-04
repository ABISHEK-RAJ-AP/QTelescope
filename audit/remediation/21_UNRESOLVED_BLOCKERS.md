# Unresolved

- No authenticated IBM, IonQ, or Rigetti response was captured in this pass. Unit behavior is tested with constructed payloads.
- The opened IBM backends page did not contain the `unit: us` property examples. The parser trusts an explicit unit and drops a missing one.
- The Hahn-echo sentence was not on the QPU page fetched. T2 is no longer labeled Ramsey globally and is not relabeled echo.
- IonQ v0.3 characterization is parsed from the documented object (`timing` in seconds, fidelity means, connectivity). Backend aggregates are not copied onto qubits. No live authenticated response was replayed.
- The other catalog providers stay stubs.
- The 1670 qubit rows and 4580 gate rows whose `source_timestamp` equals ingest time are now `LEGACY_TIMESTAMP_UNVERIFIED`. The stored numbers, including T1 0.49 µs, were not changed. No replacement measurement time was invented.
- Rigetti T1 0.49 µs was not traced to a raw characteristic in this pass and was not altered.
- Superconducting floors stay 40 µs and 30 µs. They can still flag a normal Cepheus qubit. A median is not a replacement threshold.
- `c_exec` can still double-count decoherence. It is labeled advisory.
- EWMA sigma now uses only earlier points. A jump off a flat series is an anomaly. The screen is still not a calibrated control chart, and the scan caps remain.
- Placement and device selection reject a two-qubit circuit when no coupling map is stored, unless the backend is all-to-all. Unknown queue depth does not rank ahead of a reported depth. A specific gate-to-edge mapping for an arbitrary circuit is still not solved.
- The collector attaches stored same-qubit frequency samples before alert evaluation. Spatial deviation stays a separate field.
- Full `tests/` in one process, a production frontend build, and a browser walk were not run. The previously failing OpenAPI and report-bundle tests pass after the schema fixture. The five previously timed-out files pass when given more than 30 seconds.
- Hostile acceptance review belongs in a new session. `audit/final/` was not written here.
