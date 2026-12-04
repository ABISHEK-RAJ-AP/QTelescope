# Remediation plan

Date: 2026-12-04. Scope of this pass: P0 data contracts that were reproduced in source, plus the model labels that would keep those contracts from being misread.

## Order

1. Explicit units and IBM property dates. Done in this pass.
2. Unknown queue and unknown measurement time stay null. Done.
3. Capability claims reduced to what live adapters return. Done.
4. Rigetti catalog reachability separated from job acceptance. 107-node published variant is not rejected. Done.
5. Advisory models labeled. F_limit not replaced. Shot count removed from placement probability. Missing gate duration no longer filled with 50 ns or 60 ns. Done.
6. UNKNOWN health score is null. Simulated lineage excluded from the live fleet percentage. Infidelity chart cap removed. Done.
7. Continuation: IonQ v0.3 characterization is parsed at backend scope; IBM discovery no longer invents queue 0 or heavy-hex; frequency drift is temporal; anomaly responses name their caps; in-memory tests create schema. Still not done: historical row migration, the other 14 providers, replacing superconducting floors with medians, circuit-connectivity routing, a full one-process pytest, browser pass, hostile acceptance review.

## Release gate

NOT_READY. See `23_RELEASE_READINESS_REPORT.md`.
