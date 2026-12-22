import React, { useCallback, useEffect, useState } from 'react';
import { Download, Plus } from 'lucide-react';
import { api, invalidateApiGetCache } from '../services/api';
import { ErrorState } from '../components/observability/ErrorState.jsx';
import { ConfirmDialog } from '../components/observability/ConfirmDialog.jsx';
import { BoneyardSkeleton } from '../components/ui/Skeleton';
import { notifyError, notifySuccess } from '../lib/toast.js';
import { BookingModal } from './governance/BookingModal.jsx';
import { Schedule } from './governance/Schedule.jsx';
import { Bookings } from './governance/Bookings.jsx';
import { PolicyEditor, QuotaMeters } from './governance/Limits.jsx';
import { Usage } from './governance/Usage.jsx';
import { CalendarView } from './governance/CalendarView.jsx';
import { Approvals } from './governance/Approvals.jsx';
import { Devices } from './governance/Devices.jsx';
import { at, hoursBetween, toIcs } from './governance/shared.js';
import { formatIST } from '../utils/time.js';
import './GovernanceWorkspace.css';

const TABS = [['schedule', 'Timeline'], ['calendar', 'Calendar'], ['approvals', 'Approvals'], ['bookings', 'Bookings'], ['devices', 'Devices'], ['quotas', 'Quotas'], ['usage', 'Metering'], ['rules', 'Rules & rates']];
const SAMPLE = '[Sample]';

export function GovernanceWorkspace() {
  const [tab, setTab] = useState('schedule');
  const [data, setData] = useState(null);
  const [usage, setUsage] = useState(null);
  const [days, setDays] = useState(30);
  const [error, setError] = useState('');
  const [preset, setPreset] = useState(null);
  const [focus, setFocus] = useState('');
  const [confirm, setConfirm] = useState(null);

  const load = useCallback(async () => {
    invalidateApiGetCache('');
    setError('');
    try {
      const [bookings, policy, devices, metered] = await Promise.all([
        api.listBookings(), api.getBookingPolicy(), api.getBookableDevices(), api.getMeteredUsage(days),
      ]);
      setData({ bookings: bookings.items, transitions: bookings.transitions, policy: policy.policy, canEdit: policy.can_edit, devices: devices.items, loadedAt: new Date() });
      setUsage(metered);
    } catch (e) {
      setError(e.message);
    }
  }, [days]);

  useEffect(() => { load(); }, [load]);

  if (error && !data) return <div className="page-stack"><ErrorState message={error} onRetry={load} /></div>;
  if (!data) return <BoneyardSkeleton layout="dashboard" />;

  const { bookings, transitions, policy, canEdit, devices } = data;
  const names = Object.fromEntries(devices.map((d) => [d.backend_id, d.name]));
  const now = Date.now();
  const held = bookings.filter((r) => r.state === 'active' && at(r.window_start) <= now && at(r.window_end) > now);
  const pending = bookings.filter((r) => r.state === 'requested' && at(r.window_end) > now);
  const next7 = bookings.filter((r) => r.state === 'active' && at(r.window_start) >= now && at(r.window_start) < now + 7 * 86400000);
  const alerts = (usage?.quotas || []).filter((q) => q.status !== 'ok');
  const projects = [...new Set([...bookings.map((r) => r.project_id), ...(usage?.projects || []).map((p) => p.project_id)].filter(Boolean))];
  const samples = bookings.filter((r) => r.purpose.startsWith(SAMPLE) && ['requested', 'active'].includes(r.state));

  const move = async (row, state, comment) => {
    try {
      await api.moveBooking(row.reservation_id, state, comment);
      await load();
    } catch (e) {
      notifyError(e.message);
    }
  };
  const onMove = (row, state) => {
    const body = `${names[row.resource_ref] || row.resource_ref}: ${row.purpose}`;
    if (state === 'cancelled') setConfirm({ title: 'Cancel this booking?', body, confirm: 'Cancel booking', onConfirm: () => { setConfirm(null); move(row, state); } });
    else if (state === 'rejected') setConfirm({ title: 'Reject this request?', body, input: 'Reason (the requester sees it)', required: true, confirm: 'Reject', onConfirm: (text) => { setConfirm(null); move(row, state, text); } });
    else move(row, state);
  };
  const onCheckIn = async (row) => {
    try { await api.checkInBooking(row.reservation_id); await load(); } catch (e) { notifyError(e.message); }
  };
  const download = (text, type, filename) => {
    const url = URL.createObjectURL(new Blob([text], { type }));
    Object.assign(document.createElement('a'), { href: url, download: filename }).click();
    URL.revokeObjectURL(url);
  };

  const addSamples = async () => {
    const plan = [[0, 1, 3, 'QML-01', 'VQE ansatz runs', true], [0, 2, 2, 'CHEM-07', 'Molecule energy scan', false], [1, 1, 4, 'ERRC-02', 'Readout mitigation study', true], [2, 3, 2, 'QML-01', 'Kernel benchmark', true], [1, 4, 6, 'EDU-11', 'Student lab session', false]];
    let made = 0;
    for (const [d, day, hours, project, purpose, approve] of plan) {
      const device = devices[d % devices.length];
      const start = new Date(now + day * 86400000);
      start.setHours(10 + d * 2, 0, 0, 0);
      try {
        const row = await api.createBooking({ resource_ref: device.backend_id, project_id: project, purpose: `${SAMPLE} ${purpose}`, window_start: start.toISOString(), window_end: new Date(start.getTime() + hours * 3600000).toISOString() });
        made += 1;
        if (approve) await api.moveBooking(row.reservation_id, 'active');
      } catch { /* a rule or role refused it */ }
    }
    notifySuccess(`${made} sample bookings added.`);
    load();
  };
  const clearSamples = async () => {
    for (const r of samples) await api.moveBooking(r.reservation_id, 'cancelled').catch(() => {});
    load();
  };

  const exportCsv = async () => {
    try {
      download(await api.getMeteredUsageCsv(days), 'text/csv', `usage-${days}d.csv`);
    } catch (e) {
      notifyError(e.message);
    }
  };

  const tiles = [
    ['In use now', held.length, `of ${devices.length} devices`, 'schedule'],
    ['Awaiting approval', pending.length, 'requests', 'approvals'],
    ['Next 7 days', Number(next7.reduce((n, r) => n + hoursBetween(r.window_start, r.window_end), 0).toFixed(1)), 'approved hours', 'schedule'],
    ['Limits to watch', alerts.length, alerts.some((q) => q.status === 'over') ? 'some over' : 'near or over', 'quotas'],
  ];

  return (
    <div className="page-stack gv-page">
      <header className="gv-head">
        <div>
          <h2>Reservations &amp; quotas <span className="gv-pill gv-pill--requested">Preview</span></h2>
          <p className="gv-note">Bookings are recorded here; they do not lock the device at the provider. Updated {formatIST(data.loadedAt, false)}.</p>
        </div>
        <div className="gv-inline">
          {samples.length ? <button type="button" className="btn btn-secondary" onClick={clearSamples}>Remove samples</button> : null}
          {!bookings.some((r) => ['requested', 'active'].includes(r.state)) && devices.length ? <button type="button" className="btn btn-secondary" onClick={addSamples}>Add sample bookings</button> : null}
          <button type="button" className="btn btn-secondary" title="Approved bookings as a calendar file" onClick={() => download(toIcs(bookings, names), 'text/calendar', 'bookings.ics')}><Download size={15} aria-hidden /> .ics</button>
          <button type="button" className="btn btn-primary" onClick={() => setPreset({})}><Plus size={15} aria-hidden /> New booking</button>
        </div>
      </header>

      <div className="gv-tiles">
        {tiles.map(([label, value, note, to]) => (
          <button key={label} type="button" className="card gv-tile" onClick={() => setTab(to)}>
            <span className="gv-tile__label">{label}</span>
            <span className="gv-tile__value">{value}</span>
            <span className="gv-note">{note}</span>
          </button>
        ))}
      </div>

      <nav className="gv-tabs" role="tablist" aria-label="Sections">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'is-active' : ''} onClick={() => setTab(id)}>{label}{id === 'approvals' && pending.length ? <span className="gv-badge">{pending.length}</span> : null}</button>
        ))}
      </nav>

      {tab === 'schedule' && <Schedule devices={devices} bookings={bookings} blackouts={policy.blackouts} onBook={setPreset} onOpen={(r) => { setFocus(r.reservation_id); setTab('bookings'); }} />}
      {tab === 'bookings' && <Bookings bookings={bookings} transitions={transitions} names={names} canManage={canEdit} focus={focus} onMove={onMove} onCheckIn={onCheckIn} />}
      {tab === 'calendar' && <CalendarView bookings={bookings} names={names} onBook={setPreset} />}
      {tab === 'approvals' && <Approvals pending={pending} bookings={bookings} names={names} usage={usage} canManage={canEdit} onMove={onMove} />}
      {tab === 'devices' && <Devices devices={devices} bookings={bookings} blackouts={policy.blackouts} onBook={setPreset} />}
      {tab === 'quotas' && (
        <section className="card gv-card" aria-label="Quota standing">
          <header className="gv-card__head">
            <h3>This month and today</h3>
            <button type="button" className="btn btn-secondary btn--xs" onClick={() => setTab('rules')}>Edit limits</button>
          </header>
          <QuotaMeters rows={usage?.quotas || []} />
        </section>
      )}
      {tab === 'usage' && <Usage usage={usage} days={days} onDays={setDays} onExport={exportCsv} />}
      {tab === 'rules' && <PolicyEditor key={JSON.stringify(policy)} policy={policy} devices={devices} canEdit={canEdit} onSave={async (draft) => { await api.saveBookingPolicy(draft); notifySuccess('Saved.'); await load(); }} />}

      {preset ? <BookingModal preset={preset} devices={devices} projects={projects} onClose={() => setPreset(null)} onDone={(made, refused) => { setPreset(null); if (made) notifySuccess(`${made} booking${made === 1 ? '' : 's'} requested.`); if (refused.length) notifyError(refused.join(' ')); load(); }} /> : null}
      {confirm ? <ConfirmDialog dlg={confirm} danger onCancel={() => setConfirm(null)} /> : null}
    </div>
  );
}
