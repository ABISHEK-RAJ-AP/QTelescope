import React, { useEffect, useState } from 'react';
import { DetailDrawer } from '../../components/observability/DetailDrawer.jsx';
import { api } from '../../services/api';
import { formatIST } from '../../utils/time.js';
import { hoursBetween, toInput } from './shared.js';

function defaults(preset) {
  const start = preset?.start ? new Date(preset.start) : new Date(Date.now() + 86400000);
  start.setMinutes(0, 0, 0);
  return {
    resource_ref: preset?.resource_ref || '',
    project_id: '',
    start: toInput(start),
    end: toInput(new Date(start.getTime() + 2 * 3600000)),
    purpose: '',
    repeat: 1,
  };
}

export function BookingModal({ preset, devices, projects, onClose, onDone }) {
  const [form, setForm] = useState(() => defaults(preset));
  const [problems, setProblems] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const validTimes = form.start && form.end && new Date(form.end) > new Date(form.start);
  const body = validTimes && form.resource_ref ? {
    resource_ref: form.resource_ref,
    project_id: form.project_id.trim() || null,
    window_start: new Date(form.start).toISOString(),
    window_end: new Date(form.end).toISOString(),
  } : null;
  const key = JSON.stringify(body);

  useEffect(() => {
    setProblems(null);
    if (!body) return undefined;
    let live = true;
    const t = setTimeout(() => {
      api.checkBooking(body).then((r) => live && setProblems(r.violations)).catch((e) => live && setError(e.message));
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const weeks = Math.min(12, Math.max(1, Number(form.repeat) || 1));
      const refused = [];
      for (let i = 0; i < weeks; i += 1) {
        const shift = (iso) => { const d = new Date(iso); d.setDate(d.getDate() + 7 * i); return d.toISOString(); };
        try {
          await api.createBooking({ ...body, window_start: shift(body.window_start), window_end: shift(body.window_end), purpose: form.purpose.trim() });
        } catch (e) {
          if (weeks === 1) throw e;
          refused.push(`Week ${i + 1}: ${e.message}`);
        }
      }
      onDone(weeks - refused.length, refused);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <DetailDrawer
      open
      title="New booking"
      subtitle="It waits for approval before it counts as held."
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={busy || !body || !form.purpose.trim() || !problems || problems.length > 0} onClick={submit}>
            {busy ? 'Sending…' : 'Request booking'}
          </button>
        </>
      )}
    >
      <div className="gv-form">
        <label>Device
          <select value={form.resource_ref} onChange={set('resource_ref')}>
            <option value="">Choose a device</option>
            {devices.map((d) => <option key={d.backend_id} value={d.backend_id}>{d.name} ({d.qubits} qubits)</option>)}
          </select>
        </label>
        <label>Project
          <input value={form.project_id} onChange={set('project_id')} list="gv-projects" maxLength={128} placeholder="Project code" />
          <datalist id="gv-projects">{projects.map((p) => <option key={p} value={p} />)}</datalist>
        </label>
        <label>Starts<input type="datetime-local" value={form.start} onChange={set('start')} /></label>
        <label>Ends<input type="datetime-local" value={form.end} onChange={set('end')} /></label>
        <label>Repeat weekly (weeks, up to 12)<input type="number" min={1} max={12} value={form.repeat} onChange={set('repeat')} /></label>
        <label className="gv-form__wide">Purpose<input value={form.purpose} onChange={set('purpose')} maxLength={512} placeholder="What the time is for" /></label>
      </div>
      {validTimes ? (
        <p className="gv-note">{formatIST(new Date(form.start), false)} → {formatIST(new Date(form.end), false)} · {Number(hoursBetween(form.start, form.end).toFixed(2))} h</p>
      ) : <p className="gv-problem">End must be after start.</p>}
      {problems?.length ? <ul className="gv-problem" role="alert">{problems.map((p) => <li key={p}>{p}</li>)}</ul> : null}
      {problems && !problems.length ? <p className="gv-ok" role="status">Passes the booking rules.</p> : null}
      {error ? <p className="gv-problem" role="alert">{error}</p> : null}
    </DetailDrawer>
  );
}
