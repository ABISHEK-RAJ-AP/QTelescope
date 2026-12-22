import React, { useState } from 'react';
import { DIMENSIONS, projectName } from './shared.js';

const STATUS = { ok: 'Within', warn: 'Near limit', over: 'Over' };

/** One row per project and measure, filterable by standing. */
export function QuotaTable({ rows, onEdit }) {
  const [filter, setFilter] = useState('');
  const shown = rows.filter((q) => !filter || q.status === filter);
  return (
    <section className="card gv-card" aria-label="Quota standing">
      <header className="gv-card__head">
        <h3>Limits this month and today</h3>
        <div className="gv-inline">
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Standing">
            <option value="">All</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button type="button" className="btn btn-secondary btn--xs" onClick={onEdit}>Edit limits</button>
        </div>
      </header>
      <div className="gv-scroll">
        <table className="gv-table">
          <thead><tr><th>Project</th><th>Measure</th><th className="gv-col-bar">Used</th><th className="num">Value</th><th>At the limit</th><th>Standing</th></tr></thead>
          <tbody>
            {shown.map((q) => (
              <tr key={`${q.project_id}-${q.dimension}`}>
                <td><strong>{projectName(q.project_id)}</strong></td>
                <td>{DIMENSIONS[q.dimension].label}{q.projected ? <div className="gv-note">Month-end estimate {q.projected} s</div> : null}</td>
                <td className="gv-col-bar">
                  <span className={`gv-meter gv-meter--${q.status}`} role="meter" aria-valuemin={0} aria-valuemax={q.limit} aria-valuenow={q.used} aria-label={DIMENSIONS[q.dimension].label}><span style={{ width: `${Math.min(100, q.pct)}%` }} /></span>
                </td>
                <td className="num">{q.used} / {q.limit} {DIMENSIONS[q.dimension].unit} · {q.pct}%</td>
                <td>{q.enforced ? 'Blocks' : 'Warns'}</td>
                <td><span className={`gv-pill gv-pill--${q.status === 'ok' ? 'active' : q.status === 'warn' ? 'requested' : 'rejected'}`}>{STATUS[q.status]}</span></td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={6} className="gv-empty">{rows.length ? 'None with that standing.' : 'No limits set.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
