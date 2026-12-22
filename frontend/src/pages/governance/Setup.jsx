import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { formatIST } from '../../utils/time.js';
import { InlineAlert } from '../../components/observability/InlineAlert.jsx';
import { Steps } from './Steps.jsx';
import { DIMENSIONS, projectName, toInput } from './shared.js';

const RULES = [
  ['min_minutes', 'Shortest booking', 'minutes', 1, 10080],
  ['max_hours', 'Longest booking', 'hours', 0.25, 720],
  ['min_notice_hours', 'Notice needed', 'hours', 0, 720],
  ['max_advance_days', 'How far ahead', 'days', 1, 730],
  ['buffer_minutes', 'Gap between bookings', 'minutes', 0, 1440],
  ['max_open_per_project', 'Open bookings per project', 'bookings', 1, 1000],
];
const SWITCHES = [
  ['block_double_booking', 'Refuse double bookings'],
  ['require_project', 'Require a project'],
  ['no_self_approval', 'No approving your own booking'],
];
const RATES = [['per_reservation_hour', 'Per booked hour'], ['per_qpu_second', 'Per QPU second'], ['per_1k_shots', 'Per 1,000 shots']];
const STEPS = ['Booking rules', 'Devices', 'Project limits', 'Blocked periods', 'Rates', 'Review'];
const num = (v) => (v === '' ? null : Number(v));
export const EMPTY_DEVICE = { bookable: true, max_hours: null, location: '', contact: '', notes: '', access_instructions: '' };

/** Fields for one device's booking settings; shared by the setup step and the inventory dialog. */
export function DeviceFields({ value, onChange }) {
  const v = { ...EMPTY_DEVICE, ...value };
  const set = (patch) => onChange({ ...v, ...patch });
  return (
    <div className="gv-form gv-form--3">
      <label className="gv-check"><input type="checkbox" checked={v.bookable} onChange={(e) => set({ bookable: e.target.checked })} />Open to booking</label>
      <label>Longest booking here (hours)<input type="number" min={0.25} max={720} step="any" value={v.max_hours ?? ''} onChange={(e) => set({ max_hours: num(e.target.value) })} /></label>
      <label>Location<input value={v.location} maxLength={120} onChange={(e) => set({ location: e.target.value })} /></label>
      <label>Contact<input value={v.contact} maxLength={120} onChange={(e) => set({ contact: e.target.value })} /></label>
      <label className="gv-form__wide">How to use it once approved (no passwords or keys)<textarea rows={3} maxLength={1000} value={v.access_instructions} onChange={(e) => set({ access_instructions: e.target.value })} /></label>
      <label className="gv-form__wide">Notes for people booking<input value={v.notes} maxLength={500} onChange={(e) => set({ notes: e.target.value })} /></label>
    </div>
  );
}

export function Setup({ policy, devices, canEdit, onSave }) {
  const [draft, setDraft] = useState(policy);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const dirty = JSON.stringify(draft) !== JSON.stringify(policy);
  // Warn before a reload or tab close throws away edits.
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const rule = (k, v) => setDraft({ ...draft, rules: { ...draft.rules, [k]: v } });
  const list = (key, i, patch) => setDraft({ ...draft, [key]: draft[key].map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const remove = (key, i) => setDraft({ ...draft, [key]: draft[key].filter((_, j) => j !== i) });
  const names = Object.fromEntries(devices.map((d) => [d.backend_id, d.name]));
  // One limit per project and measure, so a new row takes the next measure not yet used for everyone.
  const unused = Object.keys(DIMENSIONS).find((k) => !draft.quotas.some((q) => q.project_id === '*' && q.dimension === k));
  const newLimit = { project_id: unused ? '*' : '', dimension: unused || 'reservation_hours_month', limit: 40, mode: 'block' };

  const go = (e, next) => {
    // Let the browser show its own message on an out-of-range field before moving on.
    if (next > step && !e.currentTarget.form.reportValidity()) return;
    setStep(next);
  };
  const save = async (e) => {
    e.preventDefault();
    setError('');
    try { await onSave(draft); } catch (err) { setError(err.message); }
  };

  const setRules = RULES.filter(([k]) => draft.rules[k] != null).map(([k, label, unit]) => `${label}: ${draft.rules[k]} ${unit}`)
    .concat(SWITCHES.filter(([k]) => draft.rules[k]).map(([, label]) => label));
  const summary = [
    ['Booking rules', setRules, 0],
    ['Devices', Object.entries(draft.devices).map(([id, d]) => `${names[id] || id}: ${d.bookable === false ? 'closed' : 'open'}${d.max_hours ? `, up to ${d.max_hours} h` : ''}${d.location ? `, ${d.location}` : ''}`), 1],
    ['Project limits', draft.quotas.map((q) => `${projectName(q.project_id)}: ${q.limit} ${DIMENSIONS[q.dimension].unit} ${DIMENSIONS[q.dimension].label.toLowerCase()}`), 2],
    ['Blocked periods', draft.blackouts.map((b) => `${b.resource_ref === '*' ? 'All devices' : names[b.resource_ref] || b.resource_ref}: ${formatIST(b.start, false)} to ${formatIST(b.end, false)} (${b.reason})`), 3],
    ['Rates', RATES.filter(([k]) => draft.rates[k] != null).map(([k, label]) => `${label}: ${draft.rates.currency} ${draft.rates[k]}`), 4],
  ];

  return (
    <form onSubmit={save} className="card gv-card">
      <Steps steps={STEPS} current={step} reached={STEPS.length - 1} onGo={setStep} />
      {!canEdit && <p className="gv-note">Your role can view these but not change them.</p>}
      <fieldset disabled={!canEdit} className="gv-fieldset">
        {step === 0 && (
          <>
            <p className="gv-note">Empty means no limit.</p>
            <div className="gv-form gv-form--3">
              {RULES.map(([k, label, unit, min, max]) => (
                <label key={k}>{label} ({unit})<input type="number" min={min} max={max} step="any" value={draft.rules[k] ?? ''} onChange={(e) => rule(k, num(e.target.value))} /></label>
              ))}
            </div>
            <div className="gv-inline gv-inline--wrap">
              {SWITCHES.map(([k, label]) => <label key={k} className="gv-check"><input type="checkbox" checked={draft.rules[k]} onChange={(e) => rule(k, e.target.checked)} />{label}</label>)}
            </div>
          </>
        )}
        {step === 1 && devices.map((d) => (
          <div key={d.backend_id} className="gv-block">
            <strong>{d.name}</strong>
            <DeviceFields value={draft.devices[d.backend_id]} onChange={(v) => setDraft({ ...draft, devices: { ...draft.devices, [d.backend_id]: v } })} />
          </div>
        ))}
        {step === 2 && (
          <>
            {draft.quotas.map((q, i) => (
              <div className="gv-row" key={i}>
                <input value={q.project_id} required maxLength={128} aria-label="Project (* means every project)" title="* means every project" onChange={(e) => list('quotas', i, { project_id: e.target.value })} />
                <select value={q.dimension} aria-label="Measure" onChange={(e) => list('quotas', i, { dimension: e.target.value })}>
                  {Object.entries(DIMENSIONS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
                </select>
                <input type="number" min={0} step="any" required value={q.limit ?? ''} aria-label="Limit" onChange={(e) => list('quotas', i, { limit: num(e.target.value) })} />
                <select value={DIMENSIONS[q.dimension].enforced ? q.mode || 'block' : 'warn'} disabled={!DIMENSIONS[q.dimension].enforced} aria-label="At the limit"
                  title={DIMENSIONS[q.dimension].enforced ? 'What happens at the limit' : 'This platform does not submit jobs, so it can only warn'} onChange={(e) => list('quotas', i, { mode: e.target.value })}>
                  <option value="block">Block</option><option value="warn">Warn only</option>
                </select>
                <button type="button" className="gv-icon" aria-label="Remove limit" title="Remove" onClick={() => remove('quotas', i)}><Trash2 size={15} /></button>
              </div>
            ))}
            <div className="gv-inline gv-inline--wrap">
              <button type="button" className="btn btn-secondary btn--xs" onClick={() => setDraft({ ...draft, quotas: [...draft.quotas, newLimit] })}><Plus size={14} aria-hidden /> Add limit</button>
              <label className="gv-check">Warn at <input type="number" min={1} max={100} required value={draft.warn_pct ?? ''} onChange={(e) => setDraft({ ...draft, warn_pct: num(e.target.value) })} />% of a limit</label>
              <span className="gv-note">* means every project.</span>
            </div>
          </>
        )}
        {step === 3 && (
          <>
            {!draft.blackouts.length && <p className="gv-note">Maintenance or cooldown times when nothing can be booked.</p>}
            {draft.blackouts.map((b, i) => (
              <div className="gv-row gv-row--block" key={i}>
                <select value={b.resource_ref} aria-label="Device" onChange={(e) => list('blackouts', i, { resource_ref: e.target.value })}>
                  <option value="*">All devices</option>{devices.map((d) => <option key={d.backend_id} value={d.backend_id}>{d.name}</option>)}
                </select>
                {['start', 'end'].map((k) => (
                  <input key={k} type="datetime-local" required aria-label={k} value={b[k] ? toInput(new Date(b[k])) : ''} onChange={(e) => e.target.value && list('blackouts', i, { [k]: new Date(e.target.value).toISOString() })} />
                ))}
                <input value={b.reason} maxLength={200} aria-label="Reason" onChange={(e) => list('blackouts', i, { reason: e.target.value })} />
                <button type="button" className="gv-icon" aria-label="Remove period" title="Remove" onClick={() => remove('blackouts', i)}><Trash2 size={15} /></button>
              </div>
            ))}
            <button type="button" className="btn btn-secondary btn--xs" onClick={() => {
              const s = new Date(Date.now() + 2 * 86400000);
              s.setHours(9, 0, 0, 0);
              setDraft({ ...draft, blackouts: [...draft.blackouts, { resource_ref: '*', start: s.toISOString(), end: new Date(s.getTime() + 4 * 3600000).toISOString(), reason: 'Maintenance' }] });
            }}><Plus size={14} aria-hidden /> Add period</button>
          </>
        )}
        {step === 4 && (
          <>
            <p className="gv-note">Used for estimates only, not a provider invoice.</p>
            <div className="gv-form gv-form--4">
              <label>Currency<input value={draft.rates.currency} maxLength={3} pattern="[A-Z]{3}" onChange={(e) => setDraft({ ...draft, rates: { ...draft.rates, currency: e.target.value.toUpperCase() } })} /></label>
              {RATES.map(([k, label]) => (
                <label key={k}>{label}<input type="number" min={0} step="any" value={draft.rates[k] ?? ''} onChange={(e) => setDraft({ ...draft, rates: { ...draft.rates, [k]: num(e.target.value) } })} /></label>
              ))}
            </div>
          </>
        )}
        {step === 5 && (
          <dl className="gv-review">
            {summary.map(([label, items, at]) => (
              <div key={label}>
                <dt>{label} <button type="button" className="gv-link" onClick={() => setStep(at)}>Edit</button></dt>
                <dd>{items.length ? items.map((t) => <span key={t}>{t}</span>) : <span className="gv-note">Nothing set</span>}</dd>
              </div>
            ))}
          </dl>
        )}
      </fieldset>
      {error ? <InlineAlert tone="error">{error}</InlineAlert> : null}
      <div className="gv-foot">
        <button type="button" className="btn btn-secondary" disabled={!step} onClick={(e) => go(e, step - 1)}>Back</button>
        <span className="gv-note">{dirty ? 'Unsaved changes' : 'Saved'}</span>
        <span className="gv-inline">
          {dirty && <button type="button" className="btn btn-secondary" onClick={() => setDraft(policy)}>Discard</button>}
          {step < 5 && <button type="button" className="btn btn-secondary" onClick={(e) => go(e, step + 1)}>Next</button>}
          {canEdit && <button type="submit" className="btn btn-primary" disabled={!dirty}>Save</button>}
        </span>
      </div>
    </form>
  );
}
