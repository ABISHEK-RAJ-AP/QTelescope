# Provider forensics

## IBM

`parse_ibm_backend_properties` keeps `last_update_date` only when the payload has it. Per-property `date` becomes `source_timestamp` and `modality_metrics.property_dates`. T1/T2 convert to microseconds only with an explicit time unit. Frequency converts to GHz. Anharmonicity converts to MHz and keeps sign. Gate length converts to nanoseconds. Missing units are omitted.

Live IBM job listing is still empty. It is no longer advertised as `job_status`. A missing queue field is null. A reported `length_queue` of 0 stays 0.

No authenticated IBM payload was fetched in this pass.

## Rigetti

Nominal architecture stays 108. A graph of nodes 0–106 (only id 107 absent) is `published_node_variant` and is not marked incomplete. A hole at id 8 is still incomplete (`test_tc02`).

ISA reachability returns UNKNOWN, not ONLINE, including a complete 108-node graph. `pending_jobs` was already None.

Gate durations are still not parsed from Quil. They are no longer claimed in `PROVIDER_METRICS` and no longer filled with 60 ns.

The historical T1 minimum 0.49 µs was not rescaled. Raw characteristic, uncertainty, and method were not recovered from a live ISA in this pass.

## IonQ

Live status sets `pending_jobs` to None and `jobs_listing` to `unsupported`. Backend-level characterization is not ingested. Aggregate statistics are not copied onto qubits because that path does not exist yet. `PROVIDER_METRICS` for IonQ is empty.

## C-DAC

Live properties remain empty unless mock mode is on. Capability set is empty. SSRF checks in `test_adapter_honesty` still pass. No new endpoint was invented.

## Other catalog entries

The 14 stub adapters were not given fictional clients.
