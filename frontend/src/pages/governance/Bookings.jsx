import React, { useState } from 'react';
import { Ban, Check, LogIn, Unlock, X } from 'lucide-react';
import { formatIST } from '../../utils/time.js';
import { STATE_LABEL, canCheckIn, hoursBetween, phase, projectName } from './shared.js';

const ACTIONS = {
  active: { label: 'Approve', icon: Check },
  released: { label: 'Release', icon: Unlock },
  cancelled: { label: 'Cancel booking', icon: X },
  rejected: { label: 'Reject', icon: Ban },
};

export function Bookings({ bookings, transitions, names, canManage, focus, onMove, onCheckIn }) {
  const [state, setState] = useState('');
  const [query, setQuery] = useState('');
  const rows = bookings.filter((r) => (!state || r.state === state)
    && (!query || `${r.project_id} ${r.purpose} ${r.created_by} ${names[r.resource_ref]}`.toLowerCase().includes(query.toLowerCase())));
  return (
    <section className="card gv-card" aria-label="Bookings">
      <header className="gv-card__head">
        <h3>Bookings <span className="gv-count">{rows.length}</span></h3>
        <div className="gv-inline">
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search bookings" />
          <select value={state} onChange={(e) => setState(e.target.value)} aria-label="Status">
            <option value="">All statuses</option>
            {Object.entries(STATE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </header>
      <div className="gv-scroll">
        <table className="gv-table">
          <thead><tr><th>Device</th><th>Project</th><th>From</th><th>To</th><th className="num">Hours</th><th>Purpose</th><th>By</th><th>Status</th><th aria-label="Actions" /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.reservation_id} className={focus === r.reservation_id ? 'is-focus' : ''}>
                <td>{names[r.resource_ref] || r.resource_ref}</td>
                <td>{projectName(r.project_id)}</td>
                <td>{formatIST(r.window_start, false)}</td>
                <td>{formatIST(r.window_end, false)}</td>
                <td className="num">{Number(hoursBetween(r.window_start, r.window_end).toFixed(2))}</td>
                <td>{r.purpose}</td>
                <td>{r.created_by}</td>
                <td>
                  <span className={`gv-pill gv-pill--${r.state}`} title={(r.history || []).map((h) => `${STATE_LABEL[h.state]} by ${h.actor}, ${formatIST(h.at, false)}${h.comment ? `: ${h.comment}` : ''}`).join('\n')}>{phase(r)}</span>
                  {r.has_conflict ? <span className="gv-pill gv-pill--clash">Clash</span> : null}
                </td>
                <td className="gv-actions">
                  {canManage && canCheckIn(r) && (
                    <button type="button" className="gv-icon" title="Check in" aria-label="Check in" onClick={() => onCheckIn(r)}><LogIn size={15} aria-hidden /></button>
                  )}
                  {canManage && (transitions[r.state] || []).map((next) => {
                    const a = ACTIONS[next];
                    return (
                      <button key={next} type="button" className={`gv-icon gv-icon--${next}`} title={a.label} aria-label={a.label} onClick={() => onMove(r, next)}>
                        <a.icon size={15} aria-hidden />
                      </button>
                    );
                  })}
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={9} className="gv-empty">No bookings match.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
