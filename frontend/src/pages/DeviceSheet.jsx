import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { EnterpriseDataTable } from '../components/observability/EnterpriseDataTable.jsx';

const finite = (v) => v != null && Number.isFinite(Number(v));

export function median(values) {
  const s = values.filter(finite).map(Number).sort((a, b) => a - b);
  if (!s.length) return null;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const num = (d) => (v) => (finite(v) ? Number(v).toFixed(d) : '—');
const pct = (v) => {
  if (!finite(v)) return '—';
  return Number(v) > 0 && Number(v) < 0.0001 ? '<0.01%' : `${(Number(v) * 100).toFixed(2)}%`;
};
const column = (key, label, format) => ({ key, label, render: (row) => (format ? format(row[key]) : row[key]) });

function csv(filename, header, rows) {
  const text = [header, ...rows].map((r) => r.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: filename }).click();
  URL.revokeObjectURL(url);
}

/** Neighbours per qubit from a list of pairs. */
export function neighbours(count, pairs) {
  const map = new Map(Array.from({ length: count }, (_, i) => [i, new Set()]));
  pairs.forEach(([a, b]) => {
    if (!map.has(a)) map.set(a, new Set());
    if (!map.has(b)) map.set(b, new Set());
    map.get(a).add(b);
    map.get(b).add(a);
  });
  return [...map].map(([index, set]) => ({ id: index, index, degree: set.size, list: [...set].sort((a, b) => a - b).join(', ') || '—' }));
}

export function DeviceSheet({ active }) {
  const sheet = active.device;
  const [tab, setTab] = useState('qubits');
  const [gate, setGate] = useState('');
  const qubits = useMemo(() => (sheet.qubits || []).map((q) => ({ ...q, id: q.index })), [sheet]);
  const gates = useMemo(() => (sheet.gates || []).map((g, i) => ({ ...g, id: i, on: g.qubits?.join('–') || '—', error: finite(g.fidelity) ? 1 - g.fidelity : null })), [sheet]);
  const links = useMemo(() => neighbours(sheet.qubit_count || 0, sheet.coupling_map || []), [sheet]);
  const names = [...new Set(gates.map((g) => g.name))].sort();
  const two = gates.filter((g) => g.qubits?.length === 2);
  const isolated = links.filter((l) => !l.degree).length;
  const couplers = new Set((sheet.coupling_map || []).map(([a, b]) => `${Math.min(a, b)}-${Math.max(a, b)}`)).size;
  const wait = active.telemetry?.estimated_wait_time_s;

  const tiles = [
    ['Status', sheet.status, active.telemetry?.operational_status ? `Provider says ${active.telemetry.operational_status}` : ''],
    ['Qubits', sheet.qubit_count, `${qubits.length} with calibration`],
    ['Queue', sheet.queue_depth ?? '—', finite(wait) ? `about ${Math.round(wait / 60)} min wait` : 'Wait not reported'],
    ['Calibration', active.telemetry?.calibration_freshness || '—', 'Latest snapshot'],
    ['Median T1', finite(median(qubits.map((q) => q.t1_us))) ? `${median(qubits.map((q) => q.t1_us)).toFixed(1)} µs` : '—', 'Relaxation time'],
    ['Median T2', finite(median(qubits.map((q) => q.t2_us))) ? `${median(qubits.map((q) => q.t2_us)).toFixed(1)} µs` : '—', 'Coherence time'],
    ['Median readout error', pct(median(qubits.map((q) => q.readout_error))), 'Per qubit'],
    ['Median two-qubit error', pct(median(two.map((g) => g.error))), `${two.filter((g) => g.error != null).length} of ${couplers} couplers reported`],
  ];

  const views = {
    qubits: {
      rows: qubits,
      columns: [column('index', 'Qubit'), column('t1_us', 'T1 (µs)', num(1)), column('t2_us', 'T2 (µs)', num(1)), column('readout_error', 'Readout error', pct)],
      search: ['index'],
    },
    gates: {
      rows: gate ? gates.filter((g) => g.name === gate) : gates,
      columns: [column('name', 'Gate'), column('on', 'Qubits'), column('error', 'Error', pct), column('duration_us', 'Duration (µs)', num(3))],
      search: ['name', 'on'],
    },
    connectivity: {
      rows: links,
      columns: [column('index', 'Qubit'), column('degree', 'Links'), column('list', 'Connected to')],
      search: ['index'],
    },
  };
  const view = views[tab];

  return (
    <>
      <div className="dc-tiles">
        {tiles.map(([k, v, note]) => (
          <div key={k} className="dc-tile"><span className="dc-tile__k">{k}</span><span className="dc-tile__v">{v}</span><span className="dc-tile__n">{note}</span></div>
        ))}
      </div>
      {names.length ? (
        <div className="dc-gatebar" role="group" aria-label="Gates">
          <span className="dc-tile__k">Gates</span>
          {names.map((n) => (
            <button key={n} type="button" className={`dc-gate${gate === n ? ' is-active' : ''}`} aria-pressed={gate === n} onClick={() => { setGate(gate === n ? '' : n); setTab('gates'); }}>
              {n} · {gates.filter((g) => g.name === n).length}
            </button>
          ))}
        </div>
      ) : null}
      <div className="dc-tabs" role="tablist">
        {[['qubits', `Qubits (${qubits.length})`], ['gates', `Gates (${gates.length})`], ['connectivity', `Connectivity (${couplers})`]].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'is-active' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
        <button type="button" className="btn btn-secondary btn--xs" style={{ marginLeft: 'auto', alignSelf: 'center' }}
          onClick={() => csv(`${active.backend_id}-${tab}.csv`, view.columns.map((c) => c.label), view.rows.map((r) => view.columns.map((c) => r[c.key])))}>
          <Download size={14} aria-hidden /> CSV
        </button>
      </div>
      {tab === 'connectivity' && isolated && couplers ? <p className="page-hint">{isolated} qubit{isolated === 1 ? ' has' : 's have'} no links.</p> : null}
      <EnterpriseDataTable
        key={tab}
        rows={view.rows}
        columns={view.columns}
        searchKeys={view.search}
        searchPlaceholder="Search"
        pageSize={15}
        emptyTitle="Not reported"
        emptyMessage="This provider has not sent this data."
        ariaLabel={tab}
      />
    </>
  );
}
