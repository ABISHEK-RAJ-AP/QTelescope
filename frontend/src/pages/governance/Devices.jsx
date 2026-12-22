import React from 'react';
import { Link } from 'react-router-dom';
import { formatIST } from '../../utils/time.js';
import { buildBackendDetailsPath } from '../../lib/investigationLinks.js';
import { at, projectName } from './shared.js';

const WEEK = 7 * 86400000;

/** Booking view of each device: free or held now, what is next, how full the next week is. */
export function Devices({ devices, bookings, blackouts, onBook }) {
  const now = Date.now();
  return (
    <div className="gv-devices">
      {devices.map((d) => {
        const held = bookings.filter((r) => r.resource_ref === d.backend_id && r.state === 'active' && at(r.window_end) > now);
        const current = held.find((r) => at(r.window_start) <= now);
        const next = held.filter((r) => at(r.window_start) > now).sort((a, b) => at(a.window_start) - at(b.window_start))[0];
        const blocked = blackouts.find((b) => ['*', d.backend_id].includes(b.resource_ref) && at(b.start) <= now && at(b.end) > now);
        const booked = held.reduce((n, r) => n + Math.max(0, Math.min(at(r.window_end), now + WEEK) - Math.max(at(r.window_start), now)), 0);
        const pct = Math.min(100, Math.round((booked / WEEK) * 100));
        const state = blocked ? ['Blocked', 'cancelled', blocked.reason] : current ? ['Held', 'requested', `${projectName(current.project_id)} until ${formatIST(current.window_end, false)}`] : ['Free', 'active', 'No booking right now'];
        return (
          <article key={d.backend_id} className="card gv-card">
            <header className="gv-card__head">
              <h3><Link to={buildBackendDetailsPath(d.backend_id)}>{d.name}</Link></h3>
              <span className={`gv-pill gv-pill--${state[1]}`}>{state[0]}</span>
            </header>
            <p className="gv-note">{d.qubits} qubits · {d.provider_id} · device reports {d.status || 'no status'}</p>
            <p>{state[2]}</p>
            <p className="gv-note">Next: {next ? `${formatIST(next.window_start, false)} · ${projectName(next.project_id)}` : 'nothing booked'}</p>
            <span className="gv-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Booked in the next 7 days"><span style={{ width: `${pct}%` }} /></span>
            <div className="gv-item__head">
              <span className="gv-note">{pct}% of the next 7 days booked</span>
              <button type="button" className="btn btn-secondary btn--xs" onClick={() => onBook({ resource_ref: d.backend_id })}>Book</button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
