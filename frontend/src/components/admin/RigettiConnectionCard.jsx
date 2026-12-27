import React, { useState } from 'react';
import { Activity, CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { fetchApi } from '../../services/api';
import './RigettiConnectionCard.css';

/** Read-only check of the configured Rigetti QCS source. */
export function RigettiConnectionCard() {
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const run = async () => {
    setBusy(true); setErr('');
    try { setRes(await fetchApi('/providers/rigetti/probe', { force: true })); }
    catch (e) { setErr(e?.message || 'Connection check failed.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="card admin-pad rg-card" style={{ marginBottom: 14 }}>
      <div className="rg-card__head">
        <div>
          <h3 className="admin-card-title" style={{ margin: 0 }}>Rigetti QCS connection</h3>
        </div>
        <button type="button" className="btn btn-secondary btn--sm" onClick={run} disabled={busy}>
          <Activity size={14} aria-hidden /> {busy ? 'Checking…' : res ? 'Check again' : 'Run check'}
        </button>
      </div>
      {err && <p className="page-hint" role="alert">{err}</p>}
      {res && (
        <div className="rg-card__body">
          <p className={`rg-status ${res.reachable ? 'is-ok' : 'is-bad'}`}>
            {res.reachable ? <CheckCircle2 size={16} aria-hidden /> : <XCircle size={16} aria-hidden />}
            {res.reachable ? `Reachable · ${res.latency_ms} ms` : 'Not reachable'} · {res.source_host}
          </p>
          {res.processors.length > 0 && (
            <ul className="rg-list">
              {res.processors.map((p) => (
                <li key={p.processor_id}>
                  <strong>{p.processor_id}</strong>
                  <span>{p.isa_retrieved ? `${p.qubits} qubits · ${p.couplers} couplers` : 'No instruction-set data'}</span>
                </li>
              ))}
            </ul>
          )}
          {res.not_provided_by_this_source.length > 0 && <p className="page-hint rg-note"><ShieldCheck size={14} aria-hidden /> Not provided: {res.not_provided_by_this_source.join(', ')}</p>}
        </div>
      )}
    </div>
  );
}
