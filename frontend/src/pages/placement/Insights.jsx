import React, { useState } from 'react';
import { QtECharts } from '../../components/observability/QtECharts.jsx';
import { ChipMap } from './ChipMap.jsx';
import { budget, estimate } from './circuit.js';

const SCALES = [0.25, 0.5, 1, 2, 4, 8, 16];

export function Insights({ ranked, request }) {
  const [selected, setSelected] = useState(ranked[0]?.backend_id);
  const row = ranked.find((r) => r.backend_id === selected) || ranked[0];
  if (!row) return null;
  const size = { n1: request.n_one_qubit_gates, n2: request.n_two_qubit_gates, n: request.n_qubits };
  const parts = budget(row.errors, size);
  const scorable = ranked.filter((r) => estimate(r.errors, size) != null);
  return (
    <div className="pa-insights">
      <section className="card page-panel">
        <header className="pa-head">
          <h2 className="page-section-title">Where it would run</h2>
          <select className="input-control" aria-label="Backend" value={row.backend_id} onChange={(e) => setSelected(e.target.value)}>
            {ranked.map((r) => <option key={r.backend_id} value={r.backend_id}>{r.backend_name || r.backend_id}</option>)}
          </select>
        </header>
        <ChipMap backendId={row.backend_id} chosen={row.suggested_initial_layout || []} />
      </section>
      <section className="card page-panel">
        <h2 className="page-section-title">What causes the failures</h2>
        {parts ? (
          <ul className="pa-budget">
            {parts.map((p) => <li key={p.label}><span>{p.label}</span><span className="pa-bar"><span style={{ width: `${p.pct}%` }} /></span><b>{p.pct}%</b></li>)}
          </ul>
        ) : <p className="pa-note">This backend has not sent all three error rates, so there is nothing to split.</p>}
        <h2 className="page-section-title">As the circuit grows</h2>
        {scorable.length ? (
          <QtECharts
            style={{ height: 260 }}
            option={{
              tooltip: { trigger: 'axis', valueFormatter: (v) => `${v}%` },
              legend: { top: 0 },
              grid: { left: 50, right: 16, top: 36, bottom: 40 },
              xAxis: { type: 'category', name: 'gates', nameLocation: 'middle', nameGap: 26, data: SCALES.map((k) => `${k}×`) },
              yAxis: { type: 'value', min: 0, max: 100, name: '%' },
              series: scorable.map((r) => ({
                type: 'line', name: r.backend_name || r.backend_id,
                data: SCALES.map((k) => Number((estimate(r.errors, { ...size, n1: Math.round(size.n1 * k), n2: Math.round(size.n2 * k) }) * 100).toFixed(2))),
              })),
            }}
          />
        ) : <p className="pa-note">No backend has the error rates needed for an estimate.</p>}
      </section>
    </div>
  );
}
