import React, { useState } from 'react';
import { OpsMonthCalendar } from '../../components/observability/OpsMonthCalendar.jsx';
import { formatIST } from '../../utils/time.js';
import { phase, projectName, toInput } from './shared.js';

const today = () => toInput(new Date()).slice(0, 10);

/** The same month calendar the alerts workspace uses, with the chosen day listed beside it. */
export function CalendarView({ bookings, names, onBook }) {
  const [day, setDay] = useState(today);
  const shown = bookings.filter((r) => !['cancelled', 'rejected'].includes(r.state));
  const events = shown.map((r) => ({
    id: r.reservation_id,
    at: r.window_start,
    kind: 'booking',
    title: names[r.resource_ref] || r.resource_ref,
    groupKey: r.resource_ref,
    status: r.state === 'active' ? 'approved' : 'requested',
  }));
  const from = new Date(`${day}T00:00:00`);
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  const list = shown
    .filter((r) => new Date(r.window_start) < to && new Date(r.window_end) > from)
    .sort((a, b) => a.window_start.localeCompare(b.window_start));

  return (
    <div className="gv-split">
      <section className="card gv-card" aria-label="Month">
        <OpsMonthCalendar events={events} title="Bookings" dayDetailMode="none" variant="full" layout="stacked" onSelectDay={setDay} />
      </section>
      <section className="card gv-card" aria-label="Chosen day">
        <header className="gv-card__head">
          <h3>{from.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}</h3>
          {to > new Date() && (
            <button type="button" className="btn btn-secondary btn--xs" onClick={() => onBook({ start: Math.max(from.getTime() + 9 * 3600000, Date.now() + 3600000) })}>Book this day</button>
          )}
        </header>
        <ul className="gv-list">
          {list.map((r) => (
            <li key={r.reservation_id} className="gv-item">
              <div className="gv-item__head"><strong>{names[r.resource_ref] || r.resource_ref}</strong><span className={`gv-pill gv-pill--${r.state}`}>{phase(r)}</span></div>
              <span>{formatIST(r.window_start, false)} → {formatIST(r.window_end, false)}</span>
              <span className="gv-note">{projectName(r.project_id)} · {r.purpose}</span>
            </li>
          ))}
        </ul>
        {!list.length && <p className="gv-empty">Nothing booked.</p>}
      </section>
    </div>
  );
}
