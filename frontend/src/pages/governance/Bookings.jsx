import React, { useState } from 'react';
import { Columns3 } from 'lucide-react';
import { Ban, Check, LogIn, Unlock, X } from 'lucide-react';
import { formatIST } from '../../utils/time.js';
import { STATE_LABEL, canCheckIn, hoursBetween, isOver, phase, projectName, usePref } from './shared.js';

const ACTIONS = {
  active: { label: 'Approve', icon: Check },
  released: { label: 'Release', icon: Unlock },
  cancelled: { label: 'Cancel booking', icon: X },
  rejected: { label: 'Reject', icon: Ban },
};

const OPTIONAL = [['to', 'To'], ['hours', 'Hours'], ['purpose', 'Purpose'], ['by', 'By']];

export function Bookings({ bookings, transitions, names, canManage, onOpen, onMove, onCheckIn }) {
  const [hidden, setHidden] = usePref('qt.res.hidecols', []);
  const [dense, setDense] = usePref('qt.res.dense', false);
  const show = (k) => !hidden.includes(k);
  const [state, setState] = useState('');
  const [when, setWhen] = useState('ahead');
  const [query, setQuery] = useState('');
  const rows = bookings.filter((r) => (when === 'all' || isOver(r) === (when === 'past')) && (!state || r.state === state)
    && (!query || `${r.project_id} ${r.purpose} ${r.created_by} ${names[r.resource_ref]}`.toLowerCase().includes(query.toLowerCase())));
  return (
    <section className="card gv-card" aria-label="Bookings">
      <header className="gv-card__head">
        <h3>Bookings <span className="gv-count">{rows.length}</span></h3>
        <div className="gv-inline">
          <input maxLength={100} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search bookings" />
          <select value={when} onChange={(e) => setWhen(e.target.value)} aria-label="When">
            <option value="ahead">Current and upcoming</option><option value="past">Past</option><option value="all">Any time</option>
          </select>
          <select value={state} onChange={(e) => setState(e.target.value)} aria-label="Status">
            <option value="">All statuses</option>
            {Object.entries(STATE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <details className="gv-menu">
            <summary className="btn btn-secondary btn--xs"><Columns3 size={14} aria-hidden /> View</summary>
            <div className="gv-menu__body">
              {OPTIONAL.map(([k, label]) => (
                <label key={k} className="gv-check"><input type="checkbox" checked={show(k)} onChange={() => setHidden(show(k) ? [...hidden, k] : hidden.filter((x) => x !== k))} />{label}</label>
              ))}
              <label className="gv-check"><input type="checkbox" checked={dense} onChange={(e) => setDense(e.target.checked)} />Compact rows</label>
            </div>
          </details>
        </div>
      </header>
      <div className="gv-scroll">
        <table className={`gv-table${dense ? ' gv-table--dense' : ''}`}>
          <thead><tr><th>Device</th><th>Project</th><th>From</th>{show('to') && <th>To</th>}{show('hours') && <th className="num">Hours</th>}{show('purpose') && <th>Purpose</th>}{show('by') && <th>By</th>}<th>Status</th><th aria-label="Actions" /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.reservation_id}>
                <td><button type="button" className="gv-link" onClick={() => onOpen(r)}>{names[r.resource_ref] || r.resource_ref}</button></td>
                <td>{projectName(r.project_id)}</td>
                <td>{formatIST(r.window_start, false)}</td>
                {show('to') && <td>{formatIST(r.window_end, false)}</td>}
                {show('hours') && <td className="num">{Number(hoursBetween(r.window_start, r.window_end).toFixed(2))}</td>}
                {show('purpose') && <td>{r.purpose}</td>}
                {show('by') && <td>{r.created_by}</td>}
                <td>
                  <span className={`gv-pill gv-pill--${r.state}`} title={(r.history || []).map((h) => `${STATE_LABEL[h.state]} by ${h.actor}, ${formatIST(h.at, false)}${h.comment ? `: ${h.comment}` : ''}`).join('\n')}>{phase(r)}</span>
                  {r.has_conflict ? <span className="gv-pill gv-pill--clash">Clash</span> : null}
                </td>
                <td className="gv-actions">
                  {canManage && canCheckIn(r) && (
                    <button type="button" className="gv-icon" title="Check in" aria-label="Check in" onClick={() => onCheckIn(r)}><LogIn size={15} aria-hidden /></button>
                  )}
                  {canManage && (transitions[r.state] || []).filter((next) => !isOver(r) || next === 'cancelled').map((next) => {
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
