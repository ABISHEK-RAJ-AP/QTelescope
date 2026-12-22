import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { at, phase, projectName } from './shared.js';

const DAY = 86400000;

/** One row per device; bars are bookings, hatching is a blocked period. */
export function Schedule({ devices, bookings, blackouts, onBook, onOpen }) {
  const [days, setDays] = useState(3);
  const [offset, setOffset] = useState(0);
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const start = from.getTime() + offset * DAY;
  const span = days * DAY;
  const bar = (a, b) => {
    const left = Math.max(0, ((at(a) - start) / span) * 100);
    const right = Math.min(100, ((at(b) - start) / span) * 100);
    return right > left ? { left: `${left}%`, width: `${right - left}%` } : null;
  };
  const nowAt = ((Date.now() - start) / span) * 100;

  return (
    <section className="card gv-card" aria-label="Schedule">
      <header className="gv-card__head">
        <h3>Schedule</h3>
        <div className="gv-inline">
          <button type="button" className="btn btn-secondary btn--xs" onClick={() => setOffset(offset - days)} aria-label="Earlier"><ChevronLeft size={14} /></button>
          <button type="button" className="btn btn-secondary btn--xs" onClick={() => setOffset(0)}>Today</button>
          <button type="button" className="btn btn-secondary btn--xs" onClick={() => setOffset(offset + days)} aria-label="Later"><ChevronRight size={14} /></button>
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Days shown">
            <option value={1}>1 day</option><option value={3}>3 days</option><option value={7}>7 days</option><option value={14}>14 days</option><option value={28}>28 days</option>
          </select>
        </div>
      </header>
      <div className="gv-scroll">
        <div className="gv-time" style={{ '--days': days }}>
          <div className="gv-time__row gv-time__row--head">
            <span />
            <div className="gv-time__track">
              {Array.from({ length: days }, (_, i) => new Date(start + i * DAY)).map((d) => (
                <span key={d.getTime()} className="gv-time__day">
                  {days > 14 ? d.getDate() : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' })}
                </span>
              ))}
            </div>
          </div>
          {devices.map((dev) => (
            <div key={dev.backend_id} className="gv-time__row">
              <span className="gv-time__name" title={dev.name}>{dev.name}</span>
              <div
                className="gv-time__track"
                onClick={(e) => {
                  if (e.target !== e.currentTarget) return;
                  const box = e.currentTarget.getBoundingClientRect();
                  const when = start + ((e.clientX - box.left) / box.width) * span;
                  if (when > Date.now()) onBook({ resource_ref: dev.backend_id, start: when });
                }}
              >
                {blackouts.filter((b) => b.resource_ref === '*' || b.resource_ref === dev.backend_id).map((b) => {
                  const style = bar(b.start, b.end);
                  return style && <span key={`${b.start}-${b.reason}`} className="gv-time__block" style={style} title={`Blocked: ${b.reason}`} />;
                })}
                {bookings.filter((r) => r.resource_ref === dev.backend_id && !['cancelled', 'rejected'].includes(r.state)).map((r) => {
                  const style = bar(r.window_start, r.window_end);
                  return style && (
                    <button
                      key={r.reservation_id}
                      type="button"
                      className={`gv-time__bar gv-time__bar--${r.state}${r.has_conflict ? ' is-clash' : ''}`}
                      style={style}
                      aria-label={`${projectName(r.project_id)}, ${phase(r)}`}
                      title={`${projectName(r.project_id)} · ${phase(r)} · ${r.purpose}`}
                      onClick={() => onOpen(r)}
                    >
                      {parseFloat(style.width) > 4 ? r.project_id || r.purpose : ''}
                    </button>
                  );
                })}
                {nowAt > 0 && nowAt < 100 && <span className="gv-time__now" style={{ left: `${nowAt}%` }} />}
              </div>
            </div>
          ))}
        </div>
      </div>
      <p className="gv-legend">
        <span className="gv-key gv-key--requested">Awaiting approval</span>
        <span className="gv-key gv-key--active">Approved</span>
        <span className="gv-key gv-key--released">Released</span>
        <span className="gv-key gv-key--clash">Clash</span>
        <span className="gv-key gv-key--block">Blocked</span>
        <span className="gv-note">Click an empty future slot to book it.</span>
      </p>
    </section>
  );
}
