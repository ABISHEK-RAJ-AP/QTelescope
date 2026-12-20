import { formatISTTime } from '../../utils/time';
import { fmt } from './topologyHelpers.js';

export function CalibrationCompare({ snapshots, selectedIds, onSelectIds }) {
  if (!snapshots?.length) return <p className="page-hint">No calibration history available.</p>;

  const [a, b] = selectedIds;
  const snapA = snapshots.find((s) => s.id === a);
  const snapB = snapshots.find((s) => s.id === b);

  const METRICS = ['t1_us', 't2_us', 'readout_error', 'gate_error_1q', 'gate_error_2q'];
  const LABELS = { t1_us: 'T1 (µs)', t2_us: 'T2 (µs)', readout_error: 'Readout error', gate_error_1q: '1Q gate error', gate_error_2q: '2Q gate error' };

  return (
    <div className="topo-compare">
      <div className="topo-compare__selects">
        <label className="topo-compare__label outline-field">
          <span>Snapshot A</span>
          <select className="input-control" value={a || ''} onChange={(e) => onSelectIds([e.target.value, b])} aria-label="Calibration snapshot A">
            <option value="">Select snapshot</option>
            {snapshots.map((s) => <option key={s.id} value={s.id}>{s.calibrated_at ? formatISTTime(s.calibrated_at) : s.id}</option>)}
          </select>
        </label>
        <label className="topo-compare__label outline-field">
          <span>Snapshot B</span>
          <select className="input-control" value={b || ''} onChange={(e) => onSelectIds([a, e.target.value])} aria-label="Calibration snapshot B">
            <option value="">Select snapshot</option>
            {snapshots.map((s) => <option key={s.id} value={s.id}>{s.calibrated_at ? formatISTTime(s.calibrated_at) : s.id}</option>)}
          </select>
        </label>
      </div>
      {snapA && snapB ? (
        <table className="custom-table custom-table--dense topo-compare__table">
          <thead>
            <tr>
              <th>Metric</th>
              <th>Snapshot A</th>
              <th>Snapshot B</th>
              <th>Δ</th>
            </tr>
          </thead>
          <tbody>
            {METRICS.map((m) => {
              const va = snapA[m]; const vb = snapB[m];
              const delta = va != null && vb != null ? vb - va : null;
              const pct = delta != null && va !== 0 ? (delta / Math.abs(va)) * 100 : null;
              const tone = delta == null ? '' : Math.abs(delta) > 0.01 * (va || 1) ? 'topo-delta--sig' : '';
              return (
                <tr key={m}>
                  <td>{LABELS[m]}</td>
                  <td className="font-mono topo-qtable__num">{fmt(va, 4)}</td>
                  <td className="font-mono topo-qtable__num">{fmt(vb, 4)}</td>
                  <td className={`font-mono topo-qtable__num ${tone}`}>
                    {delta == null ? 'N/A' : `${delta >= 0 ? '+' : ''}${fmt(delta, 4)}${pct != null ? ` (${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)` : ''}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="page-hint" style={{ marginTop: 10 }}>Select two snapshots to compare their metrics.</p>
      )}
    </div>
  );
}

/** Qubit detail drawer */
