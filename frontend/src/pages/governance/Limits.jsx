import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { formatIST } from '../../utils/time.js';
import { DIMENSIONS, projectName, toInput } from './shared.js';

export function QuotaMeters({ rows }) {
  if (!rows.length) return <p className="gv-empty">No limits set yet. Add one below.</p>;
  return (
    <ul className="gv-meters">
      {rows.map((q) => (
        <li key={`${q.project_id}-${q.dimension}`}>
          <span className="gv-meters__name">{projectName(q.project_id)}</span>
          <span className="gv-note">{DIMENSIONS[q.dimension].label} · {q.enforced ? 'blocks new bookings' : 'warning only'}{q.projected ? ` · month-end estimate ${q.projected} s` : ''}</span>
          <span className={`gv-meter gv-meter--${q.status}`} role="meter" aria-valuemin={0} aria-valuemax={q.limit} aria-valuenow={q.used} aria-label={DIMENSIONS[q.dimension].label}>
            <span style={{ width: `${Math.min(100, q.pct)}%` }} />
          </span>
          <span className="gv-meters__value">{q.used} of {q.limit} {DIMENSIONS[q.dimension].unit} ({q.pct}%){q.status === 'over' ? ' · over' : q.status === 'warn' ? ' · near limit' : ''}</span>
        </li>
      ))}
    </ul>
  );
}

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
const num = (v) => (v === '' ? null : Number(v));

export function PolicyEditor({ policy, devices, canEdit, onSave }) {
  const [draft, setDraft] = useState(policy);
  const [error, setError] = useState('');
  const dirty = JSON.stringify(draft) !== JSON.stringify(policy);
  const rule = (k, v) => setDraft({ ...draft, rules: { ...draft.rules, [k]: v } });
  const list = (key, i, patch) => setDraft({ ...draft, [key]: draft[key].map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const remove = (key, i) => setDraft({ ...draft, [key]: draft[key].filter((_, j) => j !== i) });

  const save = async (e) => {
    e.preventDefault();
    setError('');
    try { await onSave(draft); } catch (err) { setError(err.message); }
  };

  return (
    <form onSubmit={save} className="gv-stack">
      <fieldset disabled={!canEdit} className="card gv-card">
        <header className="gv-card__head"><h3>Booking rules</h3><span className="gv-note">Empty means no limit.</span></header>
        <div className="gv-form gv-form--3">
          {RULES.map(([k, label, unit, min, max]) => (
            <label key={k}>{label} ({unit})
              <input type="number" min={min} max={max} step="any" value={draft.rules[k] ?? ''} onChange={(e) => rule(k, num(e.target.value))} />
            </label>
          ))}
        </div>
        <div className="gv-inline gv-inline--wrap">
          {SWITCHES.map(([k, label]) => (
            <label key={k} className="gv-check"><input type="checkbox" checked={draft.rules[k]} onChange={(e) => rule(k, e.target.checked)} />{label}</label>
          ))}
        </div>
      </fieldset>

      <fieldset disabled={!canEdit} className="card gv-card">
        <header className="gv-card__head">
          <h3>Project limits</h3>
          <button type="button" className="btn btn-secondary btn--xs" onClick={() => setDraft({ ...draft, quotas: [...draft.quotas, { project_id: '*', dimension: 'reservation_hours_month', limit: 40 }] })}><Plus size={14} aria-hidden /> Add limit</button>
        </header>
        {draft.quotas.map((q, i) => (
          <div className="gv-row" key={i}>
            <input value={q.project_id} required maxLength={128} aria-label="Project (* means every project)" title="* means every project" onChange={(e) => list('quotas', i, { project_id: e.target.value })} />
            <select value={q.dimension} aria-label="Measure" onChange={(e) => list('quotas', i, { dimension: e.target.value })}>
              {Object.entries(DIMENSIONS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
            </select>
            <input type="number" min={0} step="any" required value={q.limit ?? ''} aria-label="Limit" onChange={(e) => list('quotas', i, { limit: num(e.target.value) })} />
            <select
              value={DIMENSIONS[q.dimension].enforced ? q.mode || 'block' : 'warn'}
              disabled={!DIMENSIONS[q.dimension].enforced}
              aria-label="At the limit"
              title={DIMENSIONS[q.dimension].enforced ? 'What happens at the limit' : 'This platform does not submit jobs, so it can only warn'}
              onChange={(e) => list('quotas', i, { mode: e.target.value })}
            >
              <option value="block">Block</option><option value="warn">Warn only</option>
            </select>
            <button type="button" className="gv-icon" aria-label="Remove limit" title="Remove" onClick={() => remove('quotas', i)}><Trash2 size={15} /></button>
          </div>
        ))}
        <label className="gv-check">Warn at <input type="number" min={1} max={100} required value={draft.warn_pct ?? ''} onChange={(e) => setDraft({ ...draft, warn_pct: num(e.target.value) })} />% of a limit</label>
      </fieldset>

      <fieldset disabled={!canEdit} className="card gv-card">
        <header className="gv-card__head">
          <h3>Blocked periods</h3>
          <button
            type="button"
            className="btn btn-secondary btn--xs"
            onClick={() => {
              const s = new Date(Date.now() + 2 * 86400000);
              s.setHours(9, 0, 0, 0);
              setDraft({ ...draft, blackouts: [...draft.blackouts, { resource_ref: '*', start: s.toISOString(), end: new Date(s.getTime() + 4 * 3600000).toISOString(), reason: 'Maintenance' }] });
            }}
          ><Plus size={14} aria-hidden /> Add period</button>
        </header>
        {!draft.blackouts.length && <p className="gv-note">Maintenance or cooldown times when nothing can be booked.</p>}
        {draft.blackouts.map((b, i) => (
          <div className="gv-row gv-row--block" key={i}>
            <select value={b.resource_ref} aria-label="Device" onChange={(e) => list('blackouts', i, { resource_ref: e.target.value })}>
              <option value="*">All devices</option>
              {devices.map((d) => <option key={d.backend_id} value={d.backend_id}>{d.name}</option>)}
            </select>
            {['start', 'end'].map((k) => (
              <input key={k} type="datetime-local" required aria-label={k} title={formatIST(b[k], false)} value={b[k] ? toInput(new Date(b[k])) : ''} onChange={(e) => e.target.value && list('blackouts', i, { [k]: new Date(e.target.value).toISOString() })} />
            ))}
            <input value={b.reason} maxLength={200} aria-label="Reason" onChange={(e) => list('blackouts', i, { reason: e.target.value })} />
            <button type="button" className="gv-icon" aria-label="Remove period" title="Remove" onClick={() => remove('blackouts', i)}><Trash2 size={15} /></button>
          </div>
        ))}
      </fieldset>

      <fieldset disabled={!canEdit} className="card gv-card">
        <header className="gv-card__head"><h3>Internal rate card</h3><span className="gv-note">For estimates only. Not a provider invoice.</span></header>
        <div className="gv-form gv-form--4">
          <label>Currency<input value={draft.rates.currency} maxLength={3} pattern="[A-Z]{3}" onChange={(e) => setDraft({ ...draft, rates: { ...draft.rates, currency: e.target.value.toUpperCase() } })} /></label>
          {RATES.map(([k, label]) => (
            <label key={k}>{label}
              <input type="number" min={0} step="any" value={draft.rates[k] ?? ''} onChange={(e) => setDraft({ ...draft, rates: { ...draft.rates, [k]: num(e.target.value) } })} />
            </label>
          ))}
        </div>
      </fieldset>

      {error ? <p className="gv-problem" role="alert">{error}</p> : null}
      {canEdit ? (
        <div className="gv-inline gv-inline--end">
          <button type="button" className="btn btn-secondary" disabled={!dirty} onClick={() => setDraft(policy)}>Discard</button>
          <button type="submit" className="btn btn-primary" disabled={!dirty}>Save rules and limits</button>
        </div>
      ) : <p className="gv-note">Your role can view these but not change them.</p>}
    </form>
  );
}
