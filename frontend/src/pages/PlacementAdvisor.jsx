import { CircuitInput } from './placement/CircuitInput.jsx';
import { Insights } from './placement/Insights.jsx';
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { RefreshButton } from '../components/ui/RefreshButton.jsx';
import { usePageActions } from '../context/PageActionsContext.jsx';
import { EmptyState } from '../components/observability/EmptyState.jsx';
import { ErrorState } from '../components/observability/ErrorState.jsx';
import { InfoTooltip } from '../components/observability/InfoTooltip.jsx';
import { buildBackendDetailsPath } from '../lib/investigationLinks.js';
import { PageRelatedLink } from '../components/observability/PageRelatedNav.jsx';
import './PlacementAdvisor.css';
import { Empty } from '../components/ui/Empty.jsx';
import { intProblem } from '../lib/validators.js';
import { useFieldErrors } from '../hooks/useFieldErrors.js';

const ALGO_OPTIONS = [
  { value: '', label: 'General' },
  { value: 'vqe', label: 'VQE / QAOA (2Q-heavy)' },
  { value: 'qft', label: 'QFT / depth-heavy' },
  { value: 'sampling', label: 'Sampling / readout-heavy' },
];

const ROUTING_LABEL = { GREEN: 'Nominal', YELLOW: 'Watch', RED: 'Degraded', UNKNOWN: 'Unscored' };

export const FIELD_LIMITS = {
  n_qubits: { min: 1, max: 512, label: 'Qubits' },
  n_one_qubit_gates: { min: 0, max: 100_000_000, label: '1Q gates' },
  n_two_qubit_gates: { min: 0, max: 100_000_000, label: '2Q gates' },
  depth: { min: 1, max: 10_000_000, label: 'Depth' },
  shots: { min: 1, max: 10_000_000, label: 'Shots' },
};

const defaults = {
  n_qubits: 4,
  n_one_qubit_gates: 0,
  n_two_qubit_gates: 0,
  depth: 1,
  shots: 1024,
  algorithm_family: '',
};

export const PlacementAdvisor = () => {
  const nav = useNavigate();
  const [form, setForm] = useState(defaults);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [lastRun, setLastRun] = useState(null);
  const [autoRan, setAutoRan] = useState(false);
  const { setActions, clearActions } = usePageActions();

  const problems = Object.fromEntries(Object.entries(FIELD_LIMITS).map(([k, o]) => [k, intProblem(form[k], o)]));
  const f = useFieldErrors(problems);
  const invalid = Object.values(problems).some(Boolean);

  const run = useCallback(() => {
    if (invalid) { setError('Fix the highlighted fields and run again.'); return; }
    setError(null);
    setBusy(true);
    const body = {
      ...form,
      n_one_qubit_gates: Number(form.n_one_qubit_gates) || 0,
      n_two_qubit_gates: Number(form.n_two_qubit_gates) || 0,
      algorithm_family: form.algorithm_family || null,
    };
    api.postPlacementAdvisor(body)
      .then((r) => { setResult(r); setLastRun(new Date()); })
      .catch((e) => setError(String(e.message || e)))
      .finally(() => setBusy(false));
  }, [form, invalid]);

  useEffect(() => {
    setActions(<RefreshButton onClick={run} lastRefreshAt={lastRun} label="Re-run advisor" disabled={busy} />);
    return () => clearActions();
  }, [run, lastRun, busy, setActions, clearActions]);

  useEffect(() => {
    if (!autoRan) {
      setAutoRan(true);
      run();
    }
  }, [autoRan, run]);

  const submit = () => { if (f.check(Object.fromEntries(Object.keys(FIELD_LIMITS).map((k) => [k, `pa-${k}`])))) run(); };
  const setNum = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div className="page-stack pa-page">
      <section className="card page-panel pa-form">
        <h2 className="page-section-title" style={{ marginTop: 0 }}>
          Circuit descriptor
          <InfoTooltip label="Placement advisor v1">
            Ranks backends by estimated success probability. Degraded and quarantined qubits are avoided.
          </InfoTooltip>
        </h2>
        <CircuitInput qubits={form.n_qubits} onFill={(fields) => setForm((v) => ({ ...v, ...fields }))} />
        <div className="pa-grid">
          <label className="outline-field">
            <span>Qubits required</span>
            <input type="number" id="pa-n_qubits" step={1} className="input-control" min={1} value={form.n_qubits} onChange={setNum('n_qubits')} onBlur={() => f.touch('n_qubits')} aria-invalid={Boolean(f.shown('n_qubits'))} aria-describedby={f.shown('n_qubits') ? 'pa-n_qubits-err' : undefined} />
            {f.shown('n_qubits') ? <span id="pa-n_qubits-err" className="pa-field-error" role="alert">{f.shown('n_qubits')}</span> : null}
          </label>
          <label className="outline-field">
            <span>1Q gates (est.)</span>
            <input type="number" id="pa-n_one_qubit_gates" step={1} className="input-control" min={0} value={form.n_one_qubit_gates} onChange={setNum('n_one_qubit_gates')} onBlur={() => f.touch('n_one_qubit_gates')} aria-invalid={Boolean(f.shown('n_one_qubit_gates'))} aria-describedby={f.shown('n_one_qubit_gates') ? 'pa-n_one_qubit_gates-err' : undefined} />
            {f.shown('n_one_qubit_gates') ? <span id="pa-n_one_qubit_gates-err" className="pa-field-error" role="alert">{f.shown('n_one_qubit_gates')}</span> : null}
          </label>
          <label className="outline-field">
            <span>2Q gates (est.)</span>
            <input type="number" id="pa-n_two_qubit_gates" step={1} className="input-control" min={0} value={form.n_two_qubit_gates} onChange={setNum('n_two_qubit_gates')} onBlur={() => f.touch('n_two_qubit_gates')} aria-invalid={Boolean(f.shown('n_two_qubit_gates'))} aria-describedby={f.shown('n_two_qubit_gates') ? 'pa-n_two_qubit_gates-err' : undefined} />
            {f.shown('n_two_qubit_gates') ? <span id="pa-n_two_qubit_gates-err" className="pa-field-error" role="alert">{f.shown('n_two_qubit_gates')}</span> : null}
          </label>
          <label className="outline-field">
            <span>Depth</span>
            <input type="number" id="pa-depth" step={1} className="input-control" min={1} value={form.depth} onChange={setNum('depth')} onBlur={() => f.touch('depth')} aria-invalid={Boolean(f.shown('depth'))} aria-describedby={f.shown('depth') ? 'pa-depth-err' : undefined} />
            {f.shown('depth') ? <span id="pa-depth-err" className="pa-field-error" role="alert">{f.shown('depth')}</span> : null}
          </label>
          <label className="outline-field">
            <span>Shots</span>
            <input type="number" id="pa-shots" step={1} className="input-control" min={1} value={form.shots} onChange={setNum('shots')} onBlur={() => f.touch('shots')} aria-invalid={Boolean(f.shown('shots'))} aria-describedby={f.shown('shots') ? 'pa-shots-err' : undefined} />
            {f.shown('shots') ? <span id="pa-shots-err" className="pa-field-error" role="alert">{f.shown('shots')}</span> : null}
          </label>
          <label className="outline-field">
            <span>Workload</span>
            <select className="input-control" value={form.algorithm_family} onChange={(e) => setForm((f) => ({ ...f, algorithm_family: e.target.value }))}>
              {ALGO_OPTIONS.map((o) => <option key={o.value || 'gen'} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        </div>
        <div className="pa-actions">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={submit}>
            {busy ? 'Running…' : 'Rank backends'}
          </button>
          <PageRelatedLink onClick={() => nav('/app/resources/health')}>Health vector</PageRelatedLink>
          <PageRelatedLink onClick={() => nav('/app/telemetry/metrics')}>Metrics coverage</PageRelatedLink>
        </div>
      </section>

      {error && <ErrorState variant="panel" message={error} onRetry={run} />}

      {result && (
        <section className="card page-panel">
          <h2 className="page-section-title" style={{ marginTop: 0 }}>
            Ranking
            <InfoTooltip label="How to read this">
              <p style={{ margin: '0 0 8px' }}>{result.disclaimer}</p>
              <p style={{ margin: '0 0 8px' }}><b>ESP</b>: estimated success probability for this circuit.</p>
              <p style={{ margin: 0 }}><b>Layout</b>: suggested starting qubits.</p>
            </InfoTooltip>
          </h2>
          {result.exclusions?.length > 0 && (
            <div className="pa-exclusions" role="status">
              <strong>Excluded</strong>
              <ul>
                {result.exclusions.map((x) => (
                  <li key={x.backend_id}>{x.backend_id}: {x.reason} — {x.detail}</li>
                ))}
              </ul>
            </div>
          )}
          {!result.ranked_backends?.length ? (
            <EmptyState variant="panel" title="No eligible backends" message="All backends failed qubit-count or health gates for this descriptor." />
          ) : (
            <div className="table-container">
              <table className="custom-table custom-table--dense pa-table">
                <thead>
                  <tr>
                    <th scope="col">Backend</th>
                    <th scope="col">ESP</th>
                    <th scope="col">Healthy qubits</th>
                    <th scope="col" title="Most healthy qubits joined by couplers">Largest group</th>
                    <th scope="col">Routing</th>
                    <th scope="col">Confidence</th>
                    <th scope="col">Layout</th>
                  </tr>
                </thead>
                <tbody>
                  {result.ranked_backends.map((row) => (
                    <tr key={row.backend_id}>
                      <td>
                        <button type="button" className="fs-link" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }} onClick={() => nav(buildBackendDetailsPath(row.backend_id, 'overview'))}>
                          {row.backend_name || row.backend_id}
                        </button>
                        {row.cautions?.length ? <InfoTooltip label={`Cautions for ${row.backend_name || row.backend_id}`}>{row.cautions.join(' · ')}</InfoTooltip> : null}
                      </td>
                      <td className="font-mono">{row.estimated_success_probability == null ? <Empty /> : `${(row.estimated_success_probability * 100).toFixed(2)}%`}</td>
                      <td>{row.green_qubit_count}/{row.eligible_qubit_count}</td>
                      <td>{row.largest_healthy_group ?? <Empty />}</td>
                      <td>{ROUTING_LABEL[row.advisory_backend_state] || <Empty />}</td>
                      <td style={{ textTransform: 'capitalize' }}>{row.confidence}</td>
                      <td>
                        <code className="pa-layout">{(row.suggested_initial_layout || []).join(', ')}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {result?.ranked_backends?.length ? <Insights ranked={result.ranked_backends} request={result.request} /> : null}
    </div>
  );
};