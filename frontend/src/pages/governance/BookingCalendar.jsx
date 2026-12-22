import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { DetailDrawer } from '../../components/observability/DetailDrawer.jsx';
import '../../components/observability/OpsMonthCalendar.css';
import { formatIST } from '../../utils/time.js';
import { Schedule } from './Schedule.jsx';
import { at, phase, projectName, usePref } from './shared.js';

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const hhmm = (v) => new Date(v).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });

/** Bookings that touch a given day, earliest first. */
export function onDay(rows, day) {
  const next = addDays(day, 1);
  return rows.filter((r) => at(r.window_start) < next.getTime() && at(r.window_end) > day.getTime())
    .sort((a, b) => at(a.window_start) - at(b.window_start));
}

export function BookingCalendar({ devices, bookings, blackouts, names, onBook, onOpen }) {
  const [view, setView] = usePref('qt.res.calview', 'month');
  const [monday, setMonday] = usePref('qt.res.monday', true);
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
  const [device, setDevice] = useState('');
  const [project, setProject] = useState('');
  const [status, setStatus] = useState('');
  const [day, setDay] = useState(null);

  const projects = [...new Set(bookings.map((r) => r.project_id).filter(Boolean))].sort();
  const rows = bookings.filter((r) => !['cancelled', 'rejected'].includes(r.state)
    && (!device || r.resource_ref === device) && (!project || r.project_id === project) && (!status || r.state === status));

  const first = view === 'month' ? new Date(anchor.getFullYear(), anchor.getMonth(), 1) : anchor;
  const lead = (first.getDay() - (monday ? 1 : 0) + 7) % 7;
  const gridStart = addDays(first, -lead);
  const monthDays = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
  const count = view === 'month' ? Math.ceil((lead + monthDays) / 7) * 7 : 7;
  const cells = Array.from({ length: count }, (_, i) => addDays(gridStart, i));
  const move = (dir) => setAnchor(view === 'month' ? new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1) : addDays(anchor, 7 * dir));
  const title = view === 'month'
    ? anchor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
    : `${gridStart.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} – ${addDays(gridStart, 6).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const today = startOfDay(new Date()).getTime();
  const shownDevices = device ? devices.filter((d) => d.backend_id === device) : devices;
  const bookDay = (d) => onBook({ start: Math.max(d.getTime() + 9 * 3600000, Date.now() + 3600000) });

  return (
    <section className="card gv-card" aria-label="Calendar">
      <header className="gv-card__head">
        <div className="gv-inline">
          {view !== 'timeline' && (
            <>
              <button type="button" className="btn btn-secondary btn--xs" onClick={() => move(-1)} aria-label="Previous"><ChevronLeft size={16} /></button>
              <button type="button" className="btn btn-secondary btn--xs" onClick={() => setAnchor(startOfDay(new Date()))}>Today</button>
              <button type="button" className="btn btn-secondary btn--xs" onClick={() => move(1)} aria-label="Next"><ChevronRight size={16} /></button>
              <h3>{title}</h3>
            </>
          )}
        </div>
        <div className="gv-inline gv-inline--chips">
          <select value={device} onChange={(e) => setDevice(e.target.value)} aria-label="Device filter">
            <option value="">All devices</option>{devices.map((d) => <option key={d.backend_id} value={d.backend_id}>{d.name}</option>)}
          </select>
          <select value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project filter">
            <option value="">All projects</option>{projects.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter">
            <option value="">Any status</option><option value="requested">Awaiting approval</option><option value="active">Approved</option>
          </select>
          {view !== 'timeline' && <label className="gv-check"><input type="checkbox" checked={monday} onChange={(e) => setMonday(e.target.checked)} />Week starts Monday</label>}
          <div className="gv-seg" role="group" aria-label="View">
            {[['month', 'Month'], ['week', 'Week'], ['timeline', 'Timeline']].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={view === id} className={view === id ? 'is-active' : ''} onClick={() => setView(id)}>{label}</button>
            ))}
          </div>
        </div>
      </header>

      {view === 'timeline' ? (
        <Schedule devices={shownDevices} bookings={rows} blackouts={blackouts} onBook={onBook} onOpen={onOpen} />
      ) : (
        <div className="gv-scroll">
          <div className={`gv-cal gv-cal--${view}`}>
            {cells.slice(0, 7).map((d) => <div key={d.getDay()} className="ops-cal__weekday">{d.toLocaleDateString('en-IN', { weekday: 'short' })}</div>)}
            {cells.map((d) => {
              const list = onDay(rows, d);
              const max = view === 'month' ? 3 : 20;
              const outside = view === 'month' && d.getMonth() !== anchor.getMonth();
              return (
                <button key={d.getTime()} type="button" className={`ops-cal__cell gv-cal__cell${d.getTime() === today ? ' is-today' : ''}${outside ? ' is-outside' : ''}`}
                  aria-label={`${d.toDateString()}, ${list.length} bookings`} onClick={() => setDay(d)}>
                  <span className="ops-cal__day">{d.getDate()}</span>
                  {list.slice(0, max).map((r) => (
                    <span key={r.reservation_id} className={`gv-ev gv-ev--${r.state}`}>{hhmm(r.window_start)} {names[r.resource_ref] || r.resource_ref}{view === 'week' ? ` · ${projectName(r.project_id)}` : ''}</span>
                  ))}
                  {list.length > max ? <span className="ops-cal__more">+{list.length - max} more</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {day ? (
        <DetailDrawer
          open
          size="lg"
          title={day.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          subtitle={`${onDay(rows, day).length} booking${onDay(rows, day).length === 1 ? '' : 's'}`}
          onClose={() => setDay(null)}
          footer={addDays(day, 1).getTime() > Date.now() ? <button type="button" className="btn btn-primary" onClick={() => { setDay(null); bookDay(day); }}><Plus size={15} aria-hidden /> Book this day</button> : null}
        >
          <ul className="gv-list">
            {onDay(rows, day).map((r) => (
              <li key={r.reservation_id}>
                <button type="button" className="gv-item gv-item--button" onClick={() => { setDay(null); onOpen(r); }}>
                  <span className="gv-item__head"><strong>{names[r.resource_ref] || r.resource_ref}</strong><span className={`gv-pill gv-pill--${r.state}`}>{phase(r)}</span></span>
                  <span>{formatIST(r.window_start, false)} → {formatIST(r.window_end, false)}</span>
                  <span className="gv-note">{projectName(r.project_id)} · {r.purpose}</span>
                </button>
              </li>
            ))}
          </ul>
          {!onDay(rows, day).length && <p className="gv-empty">Nothing booked.</p>}
        </DetailDrawer>
      ) : null}
    </section>
  );
}
