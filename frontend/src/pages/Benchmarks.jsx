import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Download, Minus, Plus, Trash2 } from 'lucide-react';
import { api } from '../services/api.js';
import { notifyError, notifySuccess } from '../lib/toast.js';
import { buildBackendDetailsPath } from '../lib/investigationLinks.js';
import { formatIST } from '../utils/time.js';
import { BoneyardSkeleton, SkeletonRows } from '../components/ui/Skeleton.jsx';
import { ErrorState } from '../components/observability/ErrorState.jsx';
import { EmptyState } from '../components/observability/EmptyState.jsx';
import { InlineAlert } from '../components/observability/InlineAlert.jsx';
import { ConfirmDialog } from '../components/observability/ConfirmDialog.jsx';
import { QtECharts } from '../components/observability/QtECharts.jsx';
import { ResultModal } from './benchmarks/ResultModal.jsx';
import { CSV_HEADER, METRICS, formatMetric, suppression } from './benchmarks/shared.js';
import './Benchmarks.css';

const TABS = [['score', 'Scorecard'], ['trends', 'Trends'], ['results', 'Results'], ['qec', 'Error correction'], ['data', 'Data by provider']];

function Scorecard({ items }) {
  const [metric, setMetric] = useState('error_2q');
  const { better, label } = METRICS[metric];
  const ranked = items.filter((i) => i.metrics[metric].median != null)
    .sort((a, b) => (better === 'low' ? 1 : -1) * (a.metrics[metric].median - b.metrics[metric].median));
  const best = Object.fromEntries(Object.keys(METRICS).map((m) => {
    const values = items.map((i) => i.metrics[m].median).filter((v) => v != null);
    return [m, values.length > 1 ? Math[METRICS[m].better === 'low' ? 'min' : 'max'](...values) : null];
  }));
  return (
    <>
      <section className="card bm-card">
        <header className="bm-head">
          <h3>Ranked by {label.toLowerCase()}</h3>
          <select aria-label="Rank by" value={metric} onChange={(e) => setMetric(e.target.value)}>{Object.entries(METRICS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</select>
        </header>
        {ranked.length ? (
          <ol className="bm-rank">
            {ranked.map((i) => {
              const v = i.metrics[metric].median;
              const top = Math.max(...ranked.map((r) => r.metrics[metric].median)) || 1;
              return <li key={i.backend_id}><span>{i.name}</span><span className="bm-bar"><span style={{ width: `${Math.max(2, (v / top) * 100)}%` }} /></span><b>{formatMetric(metric, v)}</b></li>;
            })}
          </ol>
        ) : <EmptyState variant="inline" compact title="No values" message={`No backend has sent ${label.toLowerCase()} in the last 7 days.`} />}
        <p className="bm-note">{better === 'low' ? 'Lower is better.' : 'Higher is better.'} Different hardware types are not directly comparable on T1 and T2.</p>
      </section>
      <section className="card bm-card">
        <div className="bm-scroll">
          <table className="bm-table">
            <thead><tr><th>Backend</th><th>Qubits</th>{Object.values(METRICS).map((m) => <th key={m.label}>{m.label}</th>)}<th>Quantum volume</th><th>CLOPS</th></tr></thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.backend_id}>
                  <td><Link to={buildBackendDetailsPath(i.backend_id)}>{i.name}</Link></td>
                  <td>{i.qubits}</td>
                  {Object.keys(METRICS).map((m) => {
                    const v = i.metrics[m];
                    return <td key={m} className={v.median != null && v.median === best[m] ? 'is-best' : ''} title={v.count ? `Median of ${v.count}, ${formatIST(v.measured_at, false)}` : 'Not reported'}>{formatMetric(m, v.median)}</td>;
                  })}
                  <td>{i.quantum_volume ?? '—'}</td>
                  <td>{i.clops ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="bm-note">Median of each qubit or gate's newest reading in the last 7 days. Green marks the best in a column. A dash means the provider did not send it.</p>
      </section>
    </>
  );
}

function Trends({ items }) {
  const [backend, setBackend] = useState(items[0]?.backend_id || '');
  const [metric, setMetric] = useState('error_2q');
  const [days, setDays] = useState(30);
  const [state, setState] = useState({ points: null, error: '' });
  useEffect(() => {
    if (!backend) return undefined;
    let live = true;
    setState({ points: null, error: '' });
    api.getBenchmarkHistory(backend, metric, days)
      .then((d) => live && setState({ points: d.points, error: '' }))
      .catch((e) => live && setState({ points: [], error: e.message }));
    return () => { live = false; };
  }, [backend, metric, days]);
  const scale = METRICS[metric].unit === '%' ? 100 : 1;
  return (
    <section className="card bm-card">
      <header className="bm-head">
        <h3>{METRICS[metric].label}, daily median</h3>
        <span className="bm-controls">
          <select aria-label="Backend" value={backend} onChange={(e) => setBackend(e.target.value)}>{items.map((i) => <option key={i.backend_id} value={i.backend_id}>{i.name}</option>)}</select>
          <select aria-label="Metric" value={metric} onChange={(e) => setMetric(e.target.value)}>{Object.entries(METRICS).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</select>
          <select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 30, 90, 180].map((d) => <option key={d} value={d}>Last {d} days</option>)}</select>
        </span>
      </header>
      {state.error ? <InlineAlert tone="error">{state.error}</InlineAlert>
        : state.points === null ? <SkeletonRows rows={6} />
          : !state.points.length ? <EmptyState title="Nothing stored" message="This backend has not sent this figure in the chosen period." />
            : (
              <>
                <QtECharts
                  style={{ height: 320 }}
                  option={{
                    tooltip: { trigger: 'axis' },
                    grid: { left: 60, right: 20, top: 30, bottom: 30 },
                    xAxis: { type: 'category', data: state.points.map((p) => p.day) },
                    yAxis: { type: 'value', scale: true, name: METRICS[metric].unit },
                    series: [{ type: 'line', symbolSize: 7, data: state.points.map((p) => Number((p.median * scale).toPrecision(4))) }],
                  }}
                />
                {state.points.length < 2 ? <p className="bm-note">One day of data so far. A trend needs more.</p> : null}
              </>
            )}
    </section>
  );
}

function ResultsTable({ rows, names, qec, canEdit, onDelete }) {
  return (
    <div className="bm-scroll">
      <table className="bm-table">
        <thead><tr><th>Measured</th><th>Backend</th>{qec ? <><th>Code</th><th>Decoder</th><th>Distance</th><th>Logical error / round</th><th>Rounds</th><th>Shots</th><th>Latency (µs)</th></> : <><th>Benchmark</th><th>Value</th></>}<th>Source</th><th>Added by</th>{canEdit ? <th aria-label="Actions" /> : null}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.measured_at.slice(0, 10)}</td>
              <td>{names[r.backend_id] || r.backend_id}</td>
              {qec ? <><td>{r.code || '—'}</td><td>{r.decoder || '—'}{r.decoder_setup ? <small className="bm-note"> {r.decoder_setup}</small> : null}</td><td>{r.distance}</td><td>{r.value.toExponential(2)}</td><td>{r.rounds ?? '—'}</td><td>{r.shots?.toLocaleString() ?? '—'}</td><td>{r.latency_us ?? '—'}</td></> : <><td>{r.name}</td><td>{r.value} {r.unit}</td></>}
              <td className="bm-source">{r.source || '—'}</td>
              <td>{r.added_by}</td>
              {canEdit ? <td><button type="button" className="bm-icon" title="Delete" aria-label={`Delete ${r.name}`} onClick={() => onDelete(r)}><Trash2 size={14} /></button></td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Coverage({ items }) {
  const rows = [...Object.entries(METRICS).map(([k, m]) => [m.label, (i) => i.metrics[k].count > 0]), ['Quantum volume', (i) => i.quantum_volume != null], ['CLOPS', (i) => i.clops != null]];
  const mark = (ok) => (ok ? <span className="bm-yes"><Check size={14} aria-hidden /> Sent</span> : <span className="bm-no"><Minus size={14} aria-hidden /> Not sent</span>);
  return (
    <section className="card bm-card">
      <div className="bm-scroll">
        <table className="bm-table">
          <thead><tr><th>Figure</th>{items.map((i) => <th key={i.backend_id}>{i.name}<div className="bm-note">{i.provider_id}</div></th>)}</tr></thead>
          <tbody>
            {rows.map(([label, has]) => <tr key={label}><td>{label}</td>{items.map((i) => <td key={i.backend_id}>{mark(has(i))}</td>)}</tr>)}
            <tr><td>Live decoder telemetry</td>{items.map((i) => <td key={i.backend_id}><span className="bm-no">Import only</span></td>)}</tr>
          </tbody>
        </table>
      </div>
      <p className="bm-note">Read from what is stored for each backend in the last 7 days, so it reflects this installation, not the provider's brochure. A custom integration can push the same figures.</p>
    </section>
  );
}

export function Benchmarks() {
  const [tab, setTab] = useState('score');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const load = useCallback(() => Promise.all([api.getBenchmarkSummary(), api.getBenchmarkResults()])
    .then(([s, r]) => { setData({ items: s.items, results: r.items, canEdit: r.can_edit }); setError(''); })
    .catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  if (error && !data) return <div className="page-stack"><ErrorState message={error} onRetry={load} /></div>;
  if (!data) return <BoneyardSkeleton layout="dashboard" />;
  const { items, results, canEdit } = data;
  if (!items.length) return <div className="page-stack"><EmptyState title="No backends yet" message="Connect a provider and benchmarks appear here." /></div>;
  const names = Object.fromEntries(items.map((i) => [i.backend_id, i.name]));
  const rows = results.filter((r) => r.kind === (tab === 'qec' ? 'qec' : 'benchmark'));
  const groups = suppression(results.filter((r) => r.kind === 'qec'));

  const save = async (list) => {
    const res = await api.addBenchmarkResults(list);
    notifySuccess(`${res.added} result${res.added === 1 ? '' : 's'} saved.`);
    setAdding(null);
    await load();
  };
  const remove = (r) => setConfirm({ title: 'Delete result?', body: `${r.name} for ${names[r.backend_id] || r.backend_id} will be removed.`, confirm: 'Delete', onConfirm: async () => {
    setConfirm(null);
    try { await api.deleteBenchmarkResult(r.id); await load(); } catch (e) { notifyError(e.message); }
  } });
  const template = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([`${CSV_HEADER}\n`], { type: 'text/csv' }));
    link.download = 'benchmark-results-template.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const addBar = (kind) => (canEdit ? (
    <span className="bm-controls">
      <button type="button" className="btn btn-secondary btn--xs" onClick={template}><Download size={14} aria-hidden /> CSV template</button>
      <button type="button" className="btn btn-primary btn--xs" onClick={() => setAdding(kind)}><Plus size={14} aria-hidden /> Add result</button>
    </span>
  ) : null);

  return (
    <div className="page-stack bm-page">
      <nav className="bm-tabs" role="tablist" aria-label="Benchmark views">
        {TABS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'is-active' : ''} onClick={() => setTab(id)}>{label}</button>)}
      </nav>
      <div className="bm-body">
        {tab === 'score' && <Scorecard items={items} />}
        {tab === 'trends' && <Trends items={items} />}
        {tab === 'data' && <Coverage items={items} />}
        {tab === 'results' && (
          <section className="card bm-card">
            <header className="bm-head"><h3>Imported benchmark results</h3>{addBar('benchmark')}</header>
            {rows.length ? <ResultsTable rows={rows} names={names} canEdit={canEdit} onDelete={remove} />
              : <EmptyState title="No results yet" message="Add quantum volume, CLOPS, EPLG or your own application scores to compare them here." />}
          </section>
        )}
        {tab === 'qec' && (
          <>
            <InlineAlert tone="info" title="Results only">No connected provider streams decoder data here. Import logical error rates from your experiments; the decoder itself runs outside this platform.</InlineAlert>
            {groups.map((g) => (
              <section key={JSON.stringify([g.backend_id, g.code, g.decoder, g.setup])} className="card bm-card">
                <header className="bm-head"><h3>{[names[g.backend_id] || g.backend_id, g.code, g.decoder, g.setup].filter(Boolean).join(' · ')}</h3></header>
                {g.factors.length ? (
                  <div className="bm-lambdas">
                    {g.factors.map((f) => (
                      <div key={f.from} className={`bm-lambda${f.value > 1 ? ' is-good' : ' is-bad'}`}>
                        <span>Λ d{f.from}→d{f.to}</span><b>{f.value.toFixed(2)}</b><small>{f.value > 1 ? 'Larger code helps' : 'Larger code does not help'}</small>
                      </div>
                    ))}
                  </div>
                ) : <p className="bm-note">Add results at two distances that differ by 2 to get the suppression factor Λ.</p>}
                <QtECharts
                  style={{ height: 220 }}
                  option={{
                    tooltip: { trigger: 'axis' },
                    grid: { left: 70, right: 20, top: 20, bottom: 40 },
                    xAxis: { type: 'category', name: 'distance', nameLocation: 'middle', nameGap: 26, data: g.points.map((p) => p.distance) },
                    yAxis: { type: 'log', name: '' },
                    series: [{ type: 'line', symbolSize: 8, data: g.points.map((p) => p.value || null) }],
                  }}
                />
              </section>
            ))}
            <section className="card bm-card">
              <header className="bm-head"><h3>Imported error correction results</h3>{addBar('qec')}</header>
              {rows.length ? <ResultsTable qec rows={rows} names={names} canEdit={canEdit} onDelete={remove} />
                : <EmptyState title="No results yet" message="Add logical error rates by code distance to see whether error correction is paying off." />}
            </section>
          </>
        )}
      </div>
      {adding ? <ResultModal kind={adding} backends={items} onClose={() => setAdding(null)} onSave={save} /> : null}
      {confirm ? <ConfirmDialog danger dlg={confirm} onCancel={() => setConfirm(null)} /> : null}
    </div>
  );
}
