import React from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { DetailDrawer } from '../../components/observability/DetailDrawer.jsx';
import { formatIST } from '../../utils/time.js';
import { deviceState } from './Devices.jsx';
import { STATE_LABEL, at, hoursBetween, phase, projectName, usePref } from './shared.js';

const DAY = 86400000;
const WIDGETS = [
  ['figures', 'Key figures'], ['upcoming', 'Coming up'], ['devices', 'Device load, next 7 days'],
  ['approvals', 'Waiting for approval'], ['projects', 'Hours used by project'], ['limits', 'Limits to watch'], ['mix', 'Bookings by status'],
];

function Bars({ items, unit, empty }) {
  if (!items.length) return <p className="gv-empty">{empty}</p>;
  const top = Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="gv-bars">
      {items.map((i) => (
        <li key={i.label}>
          <span className="gv-bars__label" title={i.label}>{i.label}</span>
          <span className="gv-meter"><span style={{ width: `${(i.value / (i.max || top)) * 100}%` }} /></span>
          <span className="gv-bars__value">{i.value}{unit}</span>
        </li>
      ))}
    </ul>
  );
}

export function Dashboard({ devices, bookings, policy, usage, names, onView, onOpen, editing, setEditing }) {
  const [layout, setLayout] = usePref('qt.res.widgets', WIDGETS.map(([id]) => ({ id, on: true })));
  const now = Date.now();
  const states = devices.map((d) => ({ d, ...deviceState(d, bookings, policy, now) }));
  const approved = bookings.filter((r) => r.state === 'active');
  const pending = bookings.filter((r) => r.state === 'requested' && at(r.window_end) > now);
  const upcoming = approved.filter((r) => at(r.window_end) > now).sort((a, b) => at(a.window_start) - at(b.window_start)).slice(0, 6);
  const noShows = approved.filter((r) => at(r.window_end) <= now && at(r.window_end) > now - 30 * DAY && !r.checked_in_at).length;
  const watch = (usage?.quotas || []).filter((q) => q.status !== 'ok');
  const cost = usage?.priced ? (usage.projects || []).reduce((n, p) => n + (p.estimated_cost || 0), 0) : null;
  const nextHours = approved.filter((r) => at(r.window_start) >= now && at(r.window_start) < now + 7 * DAY).reduce((n, r) => n + hoursBetween(r.window_start, r.window_end), 0);
  const load = states.length ? Math.round(states.reduce((n, s) => n + s.pct, 0) / states.length) : 0;

  const figures = [
    ['In use now', states.filter((s) => s.state === 'Held').length, `of ${devices.length} devices`, 'inventory'],
    ['Awaiting approval', pending.length, 'requests', 'approvals'],
    ['Next 7 days', Number(nextHours.toFixed(1)), 'approved hours', 'calendar'],
    ['Average load', `${load}%`, 'next 7 days', 'inventory'],
    ['Limits to watch', watch.length, watch.some((q) => q.status === 'over') ? 'some over' : 'near or over', 'usage'],
    ['No-shows', noShows, 'last 30 days', 'bookings'],
    ['Estimated cost', cost == null ? '—' : `${usage.currency} ${Math.round(cost).toLocaleString('en-IN')}`, cost == null ? 'no rate card' : `last ${usage.days} days`, 'usage'],
  ];

  const projectItems = (usage?.projects || []).filter((p) => p.booked_hours > 0);
  const body = {
    figures: (
      <div className="gv-tiles">
        {figures.map(([label, value, note, to]) => (
          <button key={label} type="button" className="card gv-tile" onClick={() => onView(to)}>
            <span className="gv-tile__label">{label}</span><span className="gv-tile__value">{value}</span><span className="gv-note">{note}</span>
          </button>
        ))}
      </div>
    ),
    upcoming: upcoming.length ? (
      <ul className="gv-rows">
        {upcoming.map((r) => (
          <li key={r.reservation_id}><button type="button" onClick={() => onOpen(r)}>
            <span><strong>{names[r.resource_ref] || r.resource_ref}</strong> <span className="gv-note">{projectName(r.project_id)}</span></span>
            <span className="gv-note">{formatIST(r.window_start, false)} · {phase(r)}</span>
          </button></li>
        ))}
      </ul>
    ) : <p className="gv-empty">Nothing approved ahead.</p>,
    devices: <Bars items={states.map((s) => ({ label: s.d.name, value: s.pct, max: 100 }))} unit="%" empty="No devices." />,
    approvals: pending.length ? (
      <ul className="gv-rows">
        {pending.slice(0, 5).map((r) => (
          <li key={r.reservation_id}><button type="button" onClick={() => onView('approvals')}>
            <span><strong>{names[r.resource_ref] || r.resource_ref}</strong> <span className="gv-note">{projectName(r.project_id)} · {r.created_by}</span></span>
            <span className="gv-note">{formatIST(r.window_start, false)}</span>
          </button></li>
        ))}
      </ul>
    ) : <p className="gv-empty">Nothing to approve.</p>,
    projects: <Bars items={projectItems.slice(0, 8).map((p) => ({ label: projectName(p.project_id), value: p.booked_hours }))} unit=" h" empty="No booked time used yet." />,
    limits: watch.length ? <Bars items={watch.map((q) => ({ label: projectName(q.project_id), value: q.pct, max: 100 }))} unit="%" /> : <p className="gv-empty">Every project is within its limits.</p>,
    mix: <Bars items={[...Object.entries(STATE_LABEL).map(([k, label]) => ({ label, value: bookings.filter((r) => r.state === k && !(k === 'requested' && at(r.window_end) <= now)).length })), { label: 'Expired', value: bookings.filter((r) => r.state === 'requested' && at(r.window_end) <= now).length }].filter((i) => i.value)} unit="" empty="No bookings yet." />,
  };

  // A card that only says "nothing here" repeats what its figure tile already shows, so it stays hidden until it has data.
  const idle = { upcoming: !upcoming.length, approvals: !pending.length, limits: !watch.length, projects: !projectItems.length, mix: !bookings.length };

  // Widgets added later than a saved layout still show up.
  const ordered = [...layout.filter((w) => body[w.id]), ...WIDGETS.filter(([id]) => !layout.some((w) => w.id === id)).map(([id]) => ({ id, on: true }))];
  const title = Object.fromEntries(WIDGETS);
  const shift = (i, dir) => {
    const next = [...ordered];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    setLayout(next);
  };

  return (
    <div className="gv-stack">
      <div className="gv-dash">
        {ordered.filter((w) => w.on && !idle[w.id]).map((w) => (w.id === 'figures'
          ? <div key={w.id} className="gv-dash__wide">{body.figures}</div>
          : <section key={w.id} className="card gv-card" aria-label={title[w.id]}><header className="gv-card__head"><h3>{title[w.id]}</h3></header>{body[w.id]}</section>))}
      </div>
      {editing ? (
        <DetailDrawer
          open
          title="Customise dashboard"
          onClose={() => setEditing(false)}
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setLayout(WIDGETS.map(([id]) => ({ id, on: true })))}>Reset</button>
              <button type="button" className="btn btn-primary" onClick={() => setEditing(false)}>Done</button>
            </>
          )}
        >
          <ul className="gv-list">
            {ordered.map((w, i) => (
              <li key={w.id} className="gv-item gv-item__head">
                <label className="gv-check"><input type="checkbox" checked={w.on} onChange={() => setLayout(ordered.map((x) => (x.id === w.id ? { ...x, on: !x.on } : x)))} />{title[w.id]}</label>
                <span className="gv-inline">
                  <button type="button" className="gv-icon" disabled={!i} aria-label={`Move ${title[w.id]} up`} onClick={() => shift(i, -1)}><ArrowUp size={14} /></button>
                  <button type="button" className="gv-icon" disabled={i === ordered.length - 1} aria-label={`Move ${title[w.id]} down`} onClick={() => shift(i, 1)}><ArrowDown size={14} /></button>
                </span>
              </li>
            ))}
          </ul>
        </DetailDrawer>
      ) : null}
    </div>
  );
}
