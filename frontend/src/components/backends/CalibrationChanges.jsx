import React, { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { formatIST } from '../../utils/time';

const signed = (v, digits = 1) => `${v > 0 ? '+' : ''}${v.toFixed(digits)}`;

function Movers({ title, rows }) {
  return (
    <div>
      <h4>{title}</h4>
      {rows.length === 0 ? <p className="page-hint">None</p> : (
        <table className="bk-table">
          <thead><tr><th scope="col">Qubit</th><th scope="col" className="bk-r">T1 before <span style={{ textTransform: 'none' }}>(µs)</span></th><th scope="col" className="bk-r">T1 now <span style={{ textTransform: 'none' }}>(µs)</span></th><th scope="col" className="bk-r">Change</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.qubit_index}><td>Q{r.qubit_index}</td><td className="bk-r">{r.t1_old_us.toFixed(1)}</td><td className="bk-r">{r.t1_new_us.toFixed(1)}</td><td className="bk-r">{signed(r.t1_delta_us)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** What moved between the last two different calibrations. */
export function CalibrationChanges({ backendId }) {
  const [diff, setDiff] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setDiff(null);
    setError('');
    api.getCalibrationDiff(backendId, 5)
      .then((d) => live && setDiff(d))
      .catch((e) => live && setError(e.message || 'Could not compare calibrations.'));
    return () => { live = false; };
  }, [backendId]);

  return (
    <section className="card bd-panel" aria-label="Changes since the previous calibration">
      <h3>Since the previous calibration</h3>
      {error ? <p role="alert">{error}</p> : !diff ? <p className="page-hint">Loading…</p> : diff.degraded ? <p className="page-hint">{diff.message}</p> : (
        <>
          <p className="page-hint">
            {formatIST(diff.older_calibration.timestamp, false)} → {formatIST(diff.newer_calibration.timestamp, false)}. {diff.qubits_compared} qubits compared:{' '}
            <b>{diff.degraded_count}</b> lost more than 0.5 µs of T1, <b>{diff.improved_count}</b> gained, <b>{diff.readout_worse_count}</b> read out worse.
          </p>
          <div className="bd-grid">
            <Movers title="Largest drops" rows={diff.degraded_qubits} />
            <Movers title="Largest gains" rows={diff.improved} />
          </div>
        </>
      )}
    </section>
  );
}
