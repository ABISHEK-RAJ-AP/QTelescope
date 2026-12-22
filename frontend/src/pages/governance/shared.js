export const DIMENSIONS = {
  reservation_hours_month: { label: 'Booked hours a month', unit: 'h', enforced: true },
  qpu_seconds_month: { label: 'QPU seconds a month', unit: 's', enforced: false },
  jobs_day: { label: 'Jobs a day', unit: '', enforced: false },
};

export const STATE_LABEL = { requested: 'Awaiting approval', active: 'Approved', released: 'Released', cancelled: 'Cancelled', rejected: 'Rejected' };

export const projectName = (id) => (id === '*' ? 'Every project' : id || 'No project');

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
