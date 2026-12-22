import React, { useState } from 'react';
import { api } from '../../services/api';
import { rowsToCsv } from '../../lib/csvExport.js';

const hours = (s) => (s >= 3600 ? `${(s / 3600).toFixed(1)} h` : s >= 60 ? `${(s / 60).toFixed(1)} min` : `${Math.round(s)} s`);
function exportCsv(name, rows) {
  const url = URL.createObjectURL(new Blob([rowsToCsv(rows)], { type: 'text/csv' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  URL.revokeObjectURL(url);
}

/** Quantum time per user and project. Loads when opened. */
export function JobUsage({ label }) {
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const load = (d) => {
    setDays(d);
    setError('');
    api.getJobUsage(d).then((r) => setRows(r.rows)).catch((e) => setError(e.message || 'Could not load usage.'));
  };
  return (
    <details className="card jm-usage" onToggle={(e) => { if (e.currentTarget.open && !rows) load(days); }}>
      <summary>Usage by user and project</summary>
      <div className="jm-usage__bar">
        <select aria-label="Usage period" value={days} onChange={(e) => load(Number(e.target.value))}>
          {[7, 30, 90, 365].map((d) => <option key={d} value={d}>Last {d} days</option>)}
        </select>
        <button type="button" className="btn btn-secondary btn--xs" disabled={!rows?.length} onClick={() => exportCsv(`usage-${days}d.csv`, rows)}>Export CSV</button>
      </div>
      {error ? <p role="alert">{error}</p> : !rows ? <p>Loading…</p> : !rows.length ? <p>No jobs in this period.</p> : (
        <div className="jm-usage__scroll">
          <table className="custom-table">
            <thead><tr>{['User', 'Project', 'Backend', 'Jobs', 'Failed', 'Run time', 'Shots'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.user}|${r.project}|${r.backend_id}`}>
                  <td>{r.user || 'Not reported'}</td><td>{r.project || 'Not reported'}</td><td>{label(r.backend_id)}</td>
                  <td>{r.jobs}</td><td>{r.failed}</td><td>{hours(r.runtime_s)}</td><td>{r.shots.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}
