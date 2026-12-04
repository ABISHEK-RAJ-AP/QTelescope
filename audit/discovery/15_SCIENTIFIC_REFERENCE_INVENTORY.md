# 15 — Scientific and technical references found in the repository

Rule: a URL in catalog metadata or a comment is listed as **present in repo**. It was not re-fetched and it was not checked against the formula it sits near. No citation was invented.

| Reference as stored | Where | What code it is attached to | Supports the numeric claim? |
| --- | --- | --- | --- |
| https://quantum.cloud.ibm.com/ | `catalog.py` ibm docs field | IBM product home link | Does not specify T1 units or the 40 µs threshold |
| https://docs.aws.amazon.com/braket/ | catalog stub | no adapter | n/a |
| https://learn.microsoft.com/azure/quantum/ | catalog stub | no adapter | n/a |
| https://quantumai.google/ | catalog stub | no adapter | n/a |
| https://ionq.com/docs | catalog | IonQ link; characterization paths not coded | Does not prove Forte T1 in the database |
| https://docs.rigetti.com/qcs/ | catalog | Rigetti docs link | Adapter docstring says queue/jobs are absent from the OpenAPI it targets. This pass did not download that OpenAPI |
| https://docs.quantinuum.com/ | stub | none | n/a |
| https://resonance.meetiqm.com/ | stub | none | n/a |
| https://www.quera.com/ | stub | none | n/a |
| https://www.pasqal.com/ | stub | none | n/a |
| https://docs.dwavesys.com/docs/latest/leap.html | stub | none | n/a |
| https://docs.qbraid.com/ | stub | none | n/a |
| https://oxfordquantumcircuits.com/ | stub | none | n/a |
| https://cloud.xanadu.ai/ | stub | none | n/a |
| https://www.aqt.eu/ | stub | none | n/a |
| Comment “Markovian decoherence” on T2 ≤ 2 T1 | `physics_sanity.py` | flag only | Comment states the inequality. No paper DOI in the file |
| Comment “Cepheus spec” on 50 ns and 60 ns | `health_vector.py` | default t_gate | **No specification sheet or URL in the function.** UNDOCUMENTED as a citation |
| Comment that 40 µs / 30 µs aligns with seeded rules | `modality_thresholds.py` | alert and router floors | Says the numbers match other code, not a device datasheet |
| Comment ions are millisecond–second scale | `modality_thresholds.py` | 5e5 and 2e5 µs floors | Qualitative. The integers are not quoted from a paper in-repo |
| `HEALTH_MODEL_VERSION` 2.0.0-advisory | `health_vector.py` | scoring | Version label only |
| Bengaluru test module docstring | `tests/test_bengaluru_rigetti_spec.py` | ISA parser and F_limit identity | Fixture contract, not a vendor certificate |
| README “real-time T1/T2” | `README.md` | product claim | Contradicts poll snapshots and `source_timestamp == ingest` |
| `docs/audits/REMEDIATION_CHANGELOG.md` | prior audit notes | Rigetti timestamp and mock-job fixes | Internal history. Not an external standard |
| device-capabilities vocabulary | `app/integrations/device_capabilities/` | export sheet | Mapping layer. Not a primary physics reference |

## Missing references (explicit)

No in-function citation for: readout 0.08, queue 50 jobs, wait 600 s, gate error 0.01 and 0.05 and 0.02, frequency drift 50 MHz, eta 1.2 and 1.5, delta 2, C_exec 0.5, drift 15% and 30%, EWMA alpha 0.25, z 2.5 and 3.5, neutral-atom floors, simulator floors, placement ESP weights 0.85 and 0.15.

Independent scientific audit should attach vendor docs and a methods paper **after** those numbers, not treat this list as endorsement.
