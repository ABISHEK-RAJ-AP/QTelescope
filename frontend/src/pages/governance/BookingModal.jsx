import React, { useEffect, useState } from 'react';
import { InlineAlert } from '../../components/observability/InlineAlert.jsx';
import { DetailDrawer } from '../../components/observability/DetailDrawer.jsx';
import { api } from '../../services/api';
import { formatIST } from '../../utils/time.js';
import { hoursBetween, toInput } from './shared.js';
import { Steps } from './Steps.jsx';

const STEPS = ['Device', 'Time', 'Details', 'Review'];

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

export function BookingModal({ preset, devices, projects, settings = {}, onClose, onDone }) {
  const [form, setForm] = useState(() => defaults(preset));
  const [problems, setProblems] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(preset?.resource_ref ? 1 : 0);
  const [reached, setReached] = useState(step);
  const go = (i) => { setStep(i); setReached((r) => Math.max(r, i)); };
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

  const device = devices.find((d) => d.backend_id === form.resource_ref);
  const clear = problems && !problems.length;
  // The check needs a device and a time, so rule problems show from the time step on.
  const canNext = [Boolean(form.resource_ref), Boolean(validTimes), Boolean(form.purpose.trim())][step];

  return (
    <DetailDrawer
      open
      size="lg"
      title="New booking"
      subtitle="It waits for approval before it counts as held."
      onClose={onClose}
      footer={(
        <>
          <button type="button" className="btn btn-secondary" onClick={step ? () => go(step - 1) : onClose}>{step ? 'Back' : 'Cancel'}</button>
          {step < 3 ? (
            <button type="button" className="btn btn-primary" disabled={!canNext} onClick={() => go(step + 1)}>Next</button>
          ) : (
            <button type="button" className="btn btn-primary" disabled={busy || !body || !form.purpose.trim() || !clear} onClick={submit}>
              {busy ? 'Sending…' : 'Request booking'}
            </button>
          )}
        </>
      )}
    >
      <Steps steps={STEPS} current={step} reached={reached} onGo={go} />

      {step === 0 && (
        <div className="gv-pick" role="radiogroup" aria-label="Device">
          {devices.map((d) => {
            const own = settings[d.backend_id] || {};
            return (
              <button key={d.backend_id} type="button" role="radio" aria-checked={form.resource_ref === d.backend_id} disabled={own.bookable === false}
                className={`gv-pick__item${form.resource_ref === d.backend_id ? ' is-active' : ''}`}
                onClick={() => setForm((f) => ({ ...f, resource_ref: d.backend_id }))}>
                <strong>{d.name}</strong>
                <span className="gv-note">{d.qubits} qubits · {d.provider_id}{own.location ? ` · ${own.location}` : ''}</span>
                <span className="gv-note">{own.bookable === false ? 'Closed to booking' : own.max_hours ? `Up to ${own.max_hours} h` : d.status}</span>
              </button>
            );
          })}
        </div>
      )}

      {step === 1 && (
        <>
          <div className="gv-inline gv-inline--chips" role="group" aria-label="Length">
            {[1, 2, 4, 8].map((h) => (
              <button key={h} type="button" className={`gv-chip${validTimes && hoursBetween(form.start, form.end) === h ? ' is-active' : ''}`}
                onClick={() => form.start && setForm((f) => ({ ...f, end: toInput(new Date(new Date(f.start).getTime() + h * 3600000)) }))}>{h} h</button>
            ))}
          </div>
          <div className="gv-form">
            <label>Starts<input type="datetime-local" value={form.start} onChange={set('start')} /></label>
            <label>Ends<input type="datetime-local" value={form.end} onChange={set('end')} /></label>
            <label>Repeat weekly (1 to 12 weeks)<input type="number" min={1} max={12} value={form.repeat} onChange={set('repeat')} /></label>
          </div>
        </>
      )}

      {step === 2 && (
        <div className="gv-form">
          <label>Project
            <input value={form.project_id} onChange={set('project_id')} list="gv-projects" maxLength={128} placeholder="Project code" />
            <datalist id="gv-projects">{projects.map((p) => <option key={p} value={p} />)}</datalist>
          </label>
          <label className="gv-form__wide">Purpose<input value={form.purpose} onChange={set('purpose')} maxLength={512} placeholder="What the time is for" /></label>
        </div>
      )}

      {step === 3 && (
        <dl className="gv-review">
          <div><dt>Device</dt><dd>{device?.name}</dd></div>
          <div><dt>From</dt><dd>{validTimes ? formatIST(new Date(form.start), false) : '—'}</dd></div>
          <div><dt>To</dt><dd>{validTimes ? formatIST(new Date(form.end), false) : '—'}</dd></div>
          <div><dt>Length</dt><dd>{validTimes ? `${Number(hoursBetween(form.start, form.end).toFixed(2))} h` : '—'}{Number(form.repeat) > 1 ? `, ${form.repeat} weeks` : ''}</dd></div>
          <div><dt>Project</dt><dd>{form.project_id || 'None'}</dd></div>
          <div><dt>Purpose</dt><dd>{form.purpose}</dd></div>
        </dl>
      )}

      {step === 1 && !validTimes ? <InlineAlert tone="error">The end time must be after the start time.</InlineAlert> : null}
      {step > 0 && problems?.length ? (
        <InlineAlert tone="error" title="This time cannot be booked">
          {problems.map((p) => <span key={p}>{p}</span>)}
        </InlineAlert>
      ) : null}
      {step > 0 && clear ? <InlineAlert tone="success">{step === 3 ? 'Ready to send for approval.' : 'This time is available.'}</InlineAlert> : null}
      {error ? <InlineAlert tone="error">{error}</InlineAlert> : null}
    </DetailDrawer>
  );
}
