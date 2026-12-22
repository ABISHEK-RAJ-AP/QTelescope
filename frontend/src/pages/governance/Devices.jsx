import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Settings2 } from 'lucide-react';
import { DetailDrawer } from '../../components/observability/DetailDrawer.jsx';
import { formatIST } from '../../utils/time.js';
import { buildBackendDetailsPath } from '../../lib/investigationLinks.js';
import { DeviceFields, EMPTY_DEVICE } from './Setup.jsx';
import { at, projectName, usePref } from './shared.js';

const WEEK = 7 * 86400000;

export function deviceState(d, bookings, policy, now = Date.now()) {
  const held = bookings.filter((r) => r.resource_ref === d.backend_id && r.state === 'active' && at(r.window_end) > now);
  const current = held.find((r) => at(r.window_start) <= now);
  const next = held.filter((r) => at(r.window_start) > now).sort((a, b) => at(a.window_start) - at(b.window_start))[0];
  const own = { ...EMPTY_DEVICE, ...policy.devices[d.backend_id] };
  const blocked = policy.blackouts.find((b) => ['*', d.backend_id].includes(b.resource_ref) && at(b.start) <= now && at(b.end) > now);
  const booked = held.reduce((n, r) => n + Math.max(0, Math.min(at(r.window_end), now + WEEK) - Math.max(at(r.window_start), now)), 0);
  const state = !own.bookable ? 'Closed' : blocked ? 'Blocked' : current ? 'Held' : 'Free';
  return { own, current, next, blocked, state, pct: Math.min(100, Math.round((booked / WEEK) * 100)) };
}

const TONE = { Free: 'active', Held: 'requested', Blocked: 'rejected', Closed: 'cancelled' };

export function Devices({ devices, bookings, policy, canEdit, onBook, onSaveDevice }) {
  const [view, setView] = usePref('qt.res.devview', 'cards');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const rows = devices.map((d) => ({ ...d, ...deviceState(d, bookings, policy) }))
    .filter((d) => (!filter || d.state === filter) && `${d.name} ${d.provider_id} ${d.own.location}`.toLowerCase().includes(query.toLowerCase()));
  const edit = (d) => { setError(''); setEditing({ id: d.backend_id, name: d.name, value: d.own }); };
  const save = async () => {
    try { await onSaveDevice(editing.id, editing.value); setEditing(null); } catch (e) { setError(e.message); }
  };
  const detail = (d) => (d.state === 'Held' ? `${projectName(d.current.project_id)} until ${formatIST(d.current.window_end, false)}` : d.state === 'Blocked' ? d.blocked.reason : d.state === 'Closed' ? 'Not open to booking' : 'No booking right now');
  const actions = (d) => (
    <span className="gv-inline">
      {canEdit && <button type="button" className="gv-icon" title="Booking settings" aria-label={`Booking settings for ${d.name}`} onClick={() => edit(d)}><Settings2 size={15} /></button>}
      <button type="button" className="btn btn-primary btn--xs" disabled={d.state === 'Closed'} onClick={() => onBook({ resource_ref: d.backend_id })}>Book</button>
    </span>
  );
  const bar = (d) => <span className="gv-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={d.pct} aria-label="Booked in the next 7 days"><span style={{ width: `${d.pct}%` }} /></span>;

  return (
    <div className="gv-stack">
      <div className="gv-inline gv-inline--end gv-inline--chips">
        <input maxLength={100} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a device or place" aria-label="Find a device" />
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="State">
          <option value="">Any state</option>{Object.keys(TONE).map((s) => <option key={s}>{s}</option>)}
        </select>
        <div className="gv-seg" role="group" aria-label="Layout">
          {[['cards', 'Cards'], ['table', 'Table']].map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} className={view === id ? 'is-active' : ''} onClick={() => setView(id)}>{label}</button>)}
        </div>
      </div>

      {view === 'cards' ? (
        <div className="gv-devices">
          {rows.map((d) => (
            <article key={d.backend_id} className={`card gv-card gv-device gv-device--${TONE[d.state]}`}>
              <header className="gv-card__head">
                <h3><Link to={buildBackendDetailsPath(d.backend_id)}>{d.name}</Link></h3>
                <span className={`gv-pill gv-pill--${TONE[d.state]}`}>{d.state}</span>
              </header>
              <dl className="gv-facts">
                <div><dt>Qubits</dt><dd>{d.qubits}</dd></div>
                <div><dt>Device status</dt><dd>{d.status || '—'}</dd></div>
                <div><dt>Location</dt><dd>{d.own.location || '—'}</dd></div>
                <div><dt>Contact</dt><dd>{d.own.contact || '—'}</dd></div>
              </dl>
              <p>{detail(d)}</p>
              <p className="gv-note">Next: {d.next ? `${formatIST(d.next.window_start, false)} · ${projectName(d.next.project_id)}` : 'nothing booked'}</p>
              {d.own.notes ? <p className="gv-note">{d.own.notes}</p> : null}
              {bar(d)}
              <div className="gv-item__head"><span className="gv-note">{d.pct}% of the next 7 days booked</span>{actions(d)}</div>
            </article>
          ))}
        </div>
      ) : (
        <section className="card gv-card">
          <div className="gv-scroll">
            <table className="gv-table">
              <thead><tr><th>Device</th><th className="num">Qubits</th><th>Location</th><th>State</th><th>Now</th><th className="gv-col-bar">Next 7 days</th><th aria-label="Actions" /></tr></thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.backend_id}>
                    <td><Link to={buildBackendDetailsPath(d.backend_id)}>{d.name}</Link></td>
                    <td className="num">{d.qubits}</td>
                    <td>{d.own.location || '—'}</td>
                    <td><span className={`gv-pill gv-pill--${TONE[d.state]}`}>{d.state}</span></td>
                    <td>{detail(d)}</td>
                    <td className="gv-col-bar">{bar(d)}<span className="gv-note">{d.pct}%</span></td>
                    <td className="gv-actions">{actions(d)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {!rows.length && <p className="gv-empty">No device matches.</p>}

      {editing ? (
        <DetailDrawer
          open
          size="lg"
          title={editing.name}
          subtitle="Booking settings"
          onClose={() => setEditing(null)}
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={save}>Save</button>
            </>
          )}
        >
          <DeviceFields value={editing.value} onChange={(value) => setEditing({ ...editing, value })} />
          {error ? <p className="gv-problem" role="alert">{error}</p> : null}
        </DetailDrawer>
      ) : null}
    </div>
  );
}
