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

const ALGO_OPTIONS = [
  { value: '', label: 'General' },
  { value: 'vqe', label: 'VQE / QAOA (2Q-heavy)' },
  { value: 'qft', label: 'QFT / depth-heavy' },
  { value: 'sampling', label: 'Sampling / readout-heavy' },
];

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

  const run = useCallback(() => {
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
  }, [form]);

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

  const setNum = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div className="page-stack pa-page">
      <section className="card page-panel pa-form">
        <h2 className="page-section-title" style={{ marginTop: 0 }}>
          Circuit descriptor
          <InfoTooltip label="Placement advisor v1">
            Deterministic ESP-style ranking from the cached health vector. Honors QUARANTINED and RED qubits.
            Advisory only — does not submit jobs or change vendor schedulers.
          </InfoTooltip>
        </h2>
        <div className="pa-grid">
          <label className="outline-field">
            <span>Qubits required</span>
            <input type="number" className="input-control" min={1} value={form.n_qubits} onChange={setNum('n_qubits')} />
          </label>
          <label className="outline-field">
            <span>1Q gates (est.)</span>
            <input type="number" className="input-control" min={0} value={form.n_one_qubit_gates} onChange={setNum('n_one_qubit_gates')} />
          </label>
          <label className="outline-field">
            <span>2Q gates (est.)</span>
            <input type="number" className="input-control" min={0} value={form.n_two_qubit_gates} onChange={setNum('n_two_qubit_gates')} />
          </label>
          <label className="outline-field">
            <span>Depth</span>
            <input type="number" className="input-control" min={1} value={form.depth} onChange={setNum('depth')} />
          </label>
          <label className="outline-field">
            <span>Shots</span>
            <input type="number" className="input-control" min={1} value={form.shots} onChange={setNum('shots')} />
          </label>
          <label className="outline-field">
            <span>Workload</span>
            <select className="input-control" value={form.algorithm_family} onChange={(e) => setForm((f) => ({ ...f, algorithm_family: e.target.value }))}>
              {ALGO_OPTIONS.map((o) => <option key={o.value || 'gen'} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        </div>
        <div className="pa-actions">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={run}>
            {busy ? 'Running…' : 'Rank backends'}
          </button>
          <PageRelatedLink onClick={() => nav('/app/resources/health')}>Health vector</PageRelatedLink>
          <PageRelatedLink onClick={() => nav('/app/telemetry/metrics')}>Metrics coverage</PageRelatedLink>
        </div>
      </section>

      {error && <ErrorState variant="panel" message={error} onRetry={run} />}

      {result && (
        <section className="card page-panel">
          <p className="page-hint">{result.disclaimer}</p>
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
                    <th scope="col">Green qubits</th>
                    <th scope="col">Router</th>
                    <th scope="col">Confidence</th>
                    <th scope="col">Suggested layout</th>
                  </tr>
                </thead>
                <tbody>
                  {result.ranked_backends.map((row) => (
                    <tr key={row.backend_id}>
                      <td>
                        <button type="button" className="fs-link" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }} onClick={() => nav(buildBackendDetailsPath(row.backend_id, 'overview'))}>
                          {row.backend_name || row.backend_id}
                        </button>
                        {row.cautions?.length ? <div className="page-hint pa-caution">{row.cautions.join(' · ')}</div> : null}
                      </td>
                      <td className="font-mono">{(row.estimated_success_probability * 100).toFixed(2)}%</td>
                      <td>{row.green_qubit_count}/{row.eligible_qubit_count}</td>
                      <td>{row.advisory_backend_state || <Empty />}</td>
                      <td>{row.confidence}</td>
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
    </div>
  );
};