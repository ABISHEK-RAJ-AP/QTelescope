import { useState } from 'react';

export const DIMENSIONS = {
  reservation_hours_month: { label: 'Booked hours a month', unit: 'h', enforced: true },
  qpu_seconds_month: { label: 'QPU seconds a month', unit: 's', enforced: false },
  jobs_day: { label: 'Jobs a day', unit: '', enforced: false },
};

export const STATE_LABEL = { requested: 'Awaiting approval', active: 'Approved', released: 'Released', cancelled: 'Cancelled', rejected: 'Rejected' };

// Project ids from the developer studio are long; the first part is enough to tell them apart.
export const projectName = (id) => {
  if (id === '*') return 'Every project';
  if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id || '')) return id.slice(0, 8);
  return id || 'No project';
};

export const isOver = (row, now = Date.now()) => new Date(row.window_end).getTime() <= now;

export const at = (value) => new Date(value).getTime();

export function hoursBetween(start, end) {
  return Math.max(0, (at(end) - at(start)) / 3600000);
}

/** Where an approved booking is in time. */
export function phase(row, now = Date.now()) {
  if (row.state === 'requested' && at(row.window_end) <= now) return 'Expired';
  if (row.state !== 'active') return STATE_LABEL[row.state] || row.state;
  if (at(row.window_end) <= now) return row.checked_in_at ? 'Completed' : 'No-show';
  if (at(row.window_start) > now) return 'Approved';
  return row.checked_in_at ? 'In use' : 'Waiting for check-in';
}

/** datetime-local value for a Date, in the browser's own time. */
export function toInput(date) {
  const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}

export const canCheckIn = (row, now = Date.now()) => row.state === 'active' && !row.checked_in_at
  && now >= at(row.window_start) - 15 * 60000 && now < at(row.window_end);

const stamp = (value) => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const escapeText = (value) => String(value).replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');

/** Approved bookings as an iCalendar file. */
export function toIcs(rows, names) {
  const events = rows.filter((r) => r.state === 'active').map((r) => [
    'BEGIN:VEVENT', `UID:${r.reservation_id}@qtelescope`, `DTSTAMP:${stamp(Date.now())}`,
    `DTSTART:${stamp(r.window_start)}`, `DTEND:${stamp(r.window_end)}`,
    `SUMMARY:${escapeText(`${names[r.resource_ref] || r.resource_ref} · ${projectName(r.project_id)}`)}`,
    `DESCRIPTION:${escapeText(r.purpose)}`, 'END:VEVENT',
  ].join('\r\n'));
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Q-TeleScope//Bookings//EN', ...events, 'END:VCALENDAR', ''].join('\r\n');
}

/** A view setting remembered in this browser. */
export function usePref(key, initial) {
  const [value, setValue] = useState(() => {
    try { const saved = localStorage.getItem(key); return saved == null ? initial : JSON.parse(saved); } catch { return initial; }
  });
  const save = (next) => {
    setValue(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* not remembered */ }
  };
  return [value, save];
}
