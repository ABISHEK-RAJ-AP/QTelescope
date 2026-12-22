# What the on-premises controller adapter reads

Set `ONPREM_QPU_URL` (or enter it in Add backend). Every call is a read-only `GET` returning JSON.
This is the format the app accepts; a controller with a different API needs a small translator.

| Path | Body | Needed for |
| --- | --- | --- |
| `/backends` | `{"backends":[{"backend_id","backend_name","qubit_count","status","topology_type","basis_gates"}]}` | inventory |
| `/backends/{id}/properties` | `{"calibration_timestamp", "qubits":[{"qubit_index","t1","t2","readout_error","frequency"}], "gates":[{"gate_name","gate_type","qubits","error_rate","gate_length"}]}` | health, drift, alerts, placement |
| `/backends/{id}/connectivity` | `{"edges":[{"qubits":[0,1]}]}` | topology, placement |
| `/backends/{id}/jobs` | `{"jobs":[{"job_id","status","submitted_at","started_at","completed_at","runtime"}]}` | job monitoring |

Units: T1 and T2 in microseconds, frequency in GHz, gate length in nanoseconds, errors from 0 to 1.
A path the controller does not serve is shown as not collected. Queue depth is not read yet.
