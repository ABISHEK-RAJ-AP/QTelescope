import React, { useCallback, useEffect, useState } from 'react';
import { Mail, MessageSquare, Pencil, Plus, Send, Trash2, Webhook } from 'lucide-react';
import { api } from '../../services/api';
import { notifyError, notifySuccess } from '../../lib/toast.js';
import { Toggle } from '../ui/Toggle.jsx';
import { ConfirmDialog } from '../observability/ConfirmDialog.jsx';
import { emailProblem, maxLengthProblem, quietHoursProblem, webhookProblem } from '../../lib/validators.js';

const TYPE_ICON = { email: Mail, slack: MessageSquare, webhook: Webhook };
const BLANK = { name: '', type: 'slack', target: '', min_severity: 'WARNING', backends: [], quiet_on: false, qs: '22:00', qe: '07:00', crit_bypass: true, enabled: true };

function toForm(ch) {
  const q = ch.quiet_hours;
  return {
    name: ch.name || '', type: ch.type, target: '', min_severity: ch.min_severity || 'WARNING', backends: ch.backends || [],
    quiet_on: !!q, qs: q?.start || '22:00', qe: q?.end || '07:00', crit_bypass: q ? q.critical_bypasses !== false : true, enabled: ch.enabled !== false,
  };
}

function toBody(f, offset) {
  return {
    name: f.name.trim(), type: f.type, target: f.target.trim(), min_severity: f.min_severity, backends: f.backends, enabled: f.enabled,
    quiet_hours: f.quiet_on ? { start: f.qs, end: f.qe, utc_offset_minutes: offset, critical_bypasses: f.crit_bypass } : null,
  };
}

/** Alert delivery: where alerts are pushed (Slack, Teams-style webhook, email). Admin only. */
export function AlertChannelsPanel() {
  const [data, setData] = useState(null);
  const [backends, setBackends] = useState([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null); // { id?, ...fields }
  const [busy, setBusy] = useState('');
  const [del, setDel] = useState(null);
  const [touched, setTouched] = useState({});
  const [serverErr, setServerErr] = useState('');

  const load = useCallback(async () => {
    try {
      const [d, b] = await Promise.all([api.listNotificationChannels(), api.getBackendsCached(60_000).catch(() => [])]);
      setData(d); setBackends(b || []); setError('');
    } catch (e) { setError(e?.message || 'Could not load channels.'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const offset = -new Date().getTimezoneOffset();
  const set = (patch) => { setServerErr(''); setForm((f) => ({ ...f, ...patch })); };
  const touch = (k) => setTouched((t) => ({ ...t, [k]: true }));
  const closeForm = () => { setForm(null); setTouched({}); setServerErr(''); };
  const errors = form ? {
    name: maxLengthProblem(form.name, 80, 'Name'),
    target: form.type === 'email' ? emailProblem(form.target, { required: true }) : webhookProblem(form.target, data?.allowed_webhook_hosts || []),
    quiet: form.quiet_on ? quietHoursProblem(form.qs, form.qe) : null,
  } : {};
  const shown = (k) => (touched[k] || touched.all ? errors[k] : null) || (k === 'target' ? serverErr : null);
  const hasErrors = Object.values(errors).some(Boolean);

  const save = async () => {
    if (hasErrors) { setTouched({ all: true }); return; }
    setBusy('save');
    try {
      await api.saveNotificationChannel(toBody(form, offset), form.id);
      notifySuccess(form.id ? 'Channel updated.' : 'Channel added.');
      closeForm(); await load();
    } catch (e) { setServerErr(e?.message || 'Could not save channel.'); notifyError(e?.message || 'Could not save channel.'); } finally { setBusy(''); }
  };
  const test = async (ch) => {
    setBusy(ch.id);
    try {
      const r = await api.testNotificationChannel(ch.id);
      if (r.ok === false || r.error) notifyError(`Test failed: ${r.error || 'no response'}`); else notifySuccess(`Test sent to ${ch.name || ch.target_masked}.`);
    } catch (e) { notifyError(e?.message || 'Test failed.'); } finally { setBusy(''); }
  };
  if (error && !data) return <p className="us-note us-note--warn" role="alert">{error} <button type="button" className="btn btn-secondary btn--xs" onClick={load}>Retry</button></p>;
  if (!data) return <p className="us-note">Loading channels…</p>;
  const placeholder = form?.type === 'email' ? 'oncall@example.org' : 'https://hooks.slack.com/services/…';

  return (
    <>
      <section className="us-card">
        <header className="us-card__head us-card__head--row">
          <div>
            <h2 className="us-card__title">Alert delivery</h2>
            <p className="us-card__desc">Push alerts to Slack, a webhook or email. Each channel has its own minimum severity, backend scope and quiet hours.</p>
          </div>
          {!form && <button type="button" className="btn btn-primary btn--sm" onClick={() => setForm({ ...BLANK })}><Plus size={14} aria-hidden /> Add channel</button>}
        </header>

        {form && (
          <div className="us-card__body us-channel-form">
            <div className="us-grid">
              <div className="us-field"><label htmlFor="ch-name">Name</label><input maxLength={200} id="ch-name" value={form.name} onChange={(e) => set({ name: e.target.value })} onBlur={() => touch('name')} placeholder="On-call Slack" aria-invalid={Boolean(shown('name'))} aria-describedby={shown('name') ? 'ch-name-err' : undefined} />
                {shown('name') ? <span id="ch-name-err" className="us-field__error" role="alert">{shown('name')}</span> : null}</div>
              <div className="us-field"><label htmlFor="ch-type">Type</label>
                <select id="ch-type" value={form.type} onChange={(e) => set({ type: e.target.value })}>{(data.types || []).map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
              <div className="us-field us-field--span2"><label htmlFor="ch-target">{form.type === 'email' ? 'Email address' : 'Webhook URL'}</label>
                <input maxLength={200} id="ch-target" value={form.target} onChange={(e) => set({ target: e.target.value })} onBlur={() => touch('target')} placeholder={placeholder} autoComplete="off" aria-invalid={Boolean(shown('target'))} aria-describedby={shown('target') ? 'ch-target-err' : undefined} />
                {shown('target') ? <span id="ch-target-err" className="us-field__error" role="alert">{shown('target')}</span> : null}
                <span className="us-field__hint">{form.id ? 'The saved target is hidden: enter a new one to replace it. ' : ''}{form.type !== 'email' ? `Allowed hosts: ${(data.allowed_webhook_hosts || []).join(', ')}` : 'Mail needs outbound SMTP configured on the server.'}</span></div>
              <div className="us-field"><label htmlFor="ch-sev">Minimum severity</label>
                <select id="ch-sev" value={form.min_severity} onChange={(e) => set({ min_severity: e.target.value })}>{(data.severities || []).map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
              <div className="us-field"><label htmlFor="ch-be">Only these backends</label>
                <select id="ch-be" multiple size={Math.min(4, Math.max(2, backends.length))} value={form.backends} onChange={(e) => set({ backends: [...e.target.selectedOptions].map((o) => o.value) })}>
                  {backends.map((b) => <option key={b.backend_id} value={b.backend_id}>{b.backend_name || b.backend_id}</option>)}
                </select>
                <span className="us-field__hint">None selected = all backends.</span></div>
            </div>
            <ul className="us-toggle-list">
              <li className="us-toggle-row"><div className="us-toggle-row__copy"><strong>Quiet hours</strong><p>Hold notifications overnight (your local time zone).</p></div>
                <Toggle checked={form.quiet_on} aria-label="Quiet hours" onChange={(on) => set({ quiet_on: on })} /></li>
              {form.quiet_on && (
                <li className="us-toggle-row us-toggle-row--sub">
                  <div className="us-quiet"><label>From <input type="time" value={form.qs} onChange={(e) => set({ qs: e.target.value })} /></label>
                    <label>To <input type="time" value={form.qe} onChange={(e) => set({ qe: e.target.value })} /></label></div>
                  {errors.quiet ? <span className="us-field__error" role="alert">{errors.quiet}</span> : null}
                  <label className="us-check"><input type="checkbox" checked={form.crit_bypass} onChange={(e) => set({ crit_bypass: e.target.checked })} /> Critical alerts bypass quiet hours</label>
                </li>
              )}
              <li className="us-toggle-row"><div className="us-toggle-row__copy"><strong>Enabled</strong><p>Disabled channels keep their settings but send nothing.</p></div>
                <Toggle checked={form.enabled} aria-label="Enabled" onChange={(on) => set({ enabled: on })} /></li>
            </ul>
            <div className="us-actions">
              <button type="button" className="btn btn-secondary" onClick={closeForm}>Cancel</button>
              <button type="button" className="btn btn-primary" disabled={busy === 'save'} onClick={save}>{busy === 'save' ? 'Saving…' : form.id ? 'Save channel' : 'Add channel'}</button>
            </div>
          </div>
        )}

        {!form && data.channels.length === 0 && (
          <div className="us-empty"><Send size={22} aria-hidden /><strong>No delivery channels yet</strong><p>Alerts only appear in the console until you add a channel.</p></div>
        )}
        {data.channels.length > 0 && (
          <ul className="us-channel-list">
            {data.channels.map((ch) => {
              const Icon = TYPE_ICON[ch.type] || Webhook;
              return (
                <li key={ch.id} className="us-channel">
                  <span className="us-channel__icon" aria-hidden><Icon size={18} /></span>
                  <div className="us-channel__main">
                    <strong>{ch.name || ch.target_masked}</strong>
                    <span className="us-channel__meta">{ch.type} · {ch.target_masked}</span>
                    <span className="us-channel__chips">
                      <span className={`us-chip us-chip--${String(ch.min_severity).toLowerCase()}`}>{ch.min_severity}+</span>
                      <span className="us-chip">{ch.backends?.length ? `${ch.backends.length} backend${ch.backends.length > 1 ? 's' : ''}` : 'All backends'}</span>
                      {ch.quiet_hours && <span className="us-chip">Quiet {ch.quiet_hours.start}–{ch.quiet_hours.end}</span>}
                    </span>
                  </div>
                  <div className="us-channel__actions">
                    <button type="button" className="btn btn-secondary btn--xs" disabled={busy === ch.id || ch.enabled === false} onClick={() => test(ch)}><Send size={12} aria-hidden /> {busy === ch.id ? 'Sending…' : 'Test'}</button>
                    <button type="button" className="btn btn-secondary btn-icon-only" aria-label={`Edit ${ch.name || ch.target_masked}`} onClick={() => setForm({ ...toForm(ch), id: ch.id })}><Pencil size={14} /></button>
                    <button type="button" className="btn btn-secondary btn-icon-only" aria-label={`Delete ${ch.name || ch.target_masked}`} onClick={() => setDel(ch)}><Trash2 size={14} /></button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {del && (
        <ConfirmDialog danger busy={busy === 'del'} dlg={{
          title: `Delete ${del.name || 'channel'}?`, body: 'Alerts will no longer be sent to this channel. This cannot be undone.', confirm: 'Delete channel',
          onConfirm: async () => { setBusy('del'); try { await api.deleteNotificationChannel(del.id); notifySuccess('Channel deleted.'); setDel(null); await load(); } catch (e) { notifyError(e?.message || 'Delete failed.'); } finally { setBusy(''); } },
        }} onCancel={() => busy !== "del" && setDel(null)} />
      )}
    </>
  );
}
