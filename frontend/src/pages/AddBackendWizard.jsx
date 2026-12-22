import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import { api } from '../services/api';
import { BoneyardSkeleton } from '../components/ui/Skeleton';
import './AddBackendWizard.css';
import { RigettiConnectionCard } from '../components/admin/RigettiConnectionCard.jsx';
import { urlProblem } from '../lib/validators.js';
import { ProviderData } from '../components/backends/ProviderData.jsx';

const STEPS = [
  { id: 'type', label: 'Type' },
  { id: 'provider', label: 'Provider' },
  { id: 'connect', label: 'Connect' },
];

function Stepper({ step }) {
  return (
    <ol className="bk-wizard__stepper" aria-label="Progress">
      {STEPS.map((s, i) => {
        const done = i < step;
        const active = i === step;
        return (
          <li
            key={s.id}
            className={`bk-wizard__step${active ? ' is-active' : ''}${done ? ' is-done' : ''}`}
            aria-current={active ? 'step' : undefined}
          >
            <span className="bk-wizard__step-dot" aria-hidden>
              {done ? <Check size={16} strokeWidth={2.5} /> : i + 1}
            </span>
            <span className="bk-wizard__step-label">{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function AddBackendWizard({ open, onClose, onComplete, isAdmin }) {
  const [step, setStep] = useState(0);
  const [providers, setProviders] = useState([]);
  const [selected, setSelected] = useState(null);
  const [kind, setKind] = useState(null);
  const [extra, setExtra] = useState({});
  const [filter, setFilter] = useState('');
  const [token, setToken] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [busy, setBusy] = useState(false);
  const [providersLoading, setProvidersLoading] = useState(false);
  const [msg, setMsg] = useState(null);
  const [credError, setCredError] = useState(false);
  const closeRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    setStep(0);
    setSelected(null);
    setKind(null);
    setExtra({});
    setFilter('');
    setToken('');
    setEndpoint('');
    setMsg(null);
    setCredError(false);
    setProvidersLoading(true);
    api.getCredentials()
      .then((r) => setProviders(r?.providers || r || []))
      .catch(() => setProviders([]))
      .finally(() => setProvidersLoading(false));
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose?.(); };
    window.addEventListener('keydown', onKey);
    const t = window.setTimeout(() => closeRef.current?.focus(), 40);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(t);
    };
  }, [open, onClose, busy]);

  const provider = providers.find((p) => p.id === selected);
  const tokenField = (provider?.fields || []).find((f) => f.in === 'token');
  const urlField = (provider?.fields || []).find((f) => f.in === 'endpoint_url');
  const tokenRequired = Boolean(tokenField && tokenField.required !== false && !provider?.is_configured && !token.trim());
  const urlRequired = Boolean(
    urlField
    && urlField.required !== false
    && !provider?.is_configured
    && !endpoint.trim()
    && !(provider?.endpoint_url || '').trim(),
  );

  const extraFields = (provider?.fields || []).filter((f) => f.in === 'extra');
  const missingExtra = extraFields.filter((f) => !provider?.is_configured && !(extra[f.key] || '').trim());
  const isLive = provider?.adapter === 'live';

  const filteredProviders = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const ofKind = providers.filter((p) => (p.kind || 'hardware') === kind);
    if (!q) return ofKind;
    return ofKind.filter((p) => {
      const name = (p.name || p.display_name || p.id || '').toLowerCase();
      return name.includes(q) || String(p.id).toLowerCase().includes(q);
    });
  }, [providers, filter, kind]);

  const endpointProblem = urlProblem(endpoint);
  const saveAndDiscover = useCallback(async () => {
    if (!provider) return;
    if (tokenRequired || urlRequired || endpointProblem || missingExtra.length) { setCredError(true); return; }
    setBusy(true);
    setMsg(null);
    try {
      const res = await api.saveCredentials(provider.id, {
        token: token.trim() || undefined,
        endpoint_url: endpoint.trim() || provider.endpoint_url || undefined,
        extra,
      });
      setMsg({ type: res?.status === 'UNREACHABLE' ? 'err' : 'ok', text: res?.message || 'Saved.' });
      if (res?.status !== 'UNREACHABLE') onComplete?.();
    } catch (e) {
      setMsg({ type: 'err', text: String(e.message || e) });
    } finally {
      setBusy(false);
    }
  }, [provider, token, endpoint, extra, tokenRequired, urlRequired, endpointProblem, missingExtra.length, onComplete]);

  if (!open) return null;

  const stepSubtitle = [
    'What are you connecting?',
    kind === 'software' ? 'Pick the platform or API.' : 'Pick the device vendor or lab system.',
    provider ? (provider.name || provider.id) : '',
  ][step];

  const content = (
    <div className="bk-wizard" role="presentation">
      <button type="button" className="bk-wizard__backdrop" aria-label="Close" onClick={onClose} disabled={busy} />
      <div className="bk-wizard__panel" role="dialog" aria-modal="true" aria-labelledby="bk-wizard-title" aria-describedby="bk-wizard-desc">
        <header className="bk-wizard__head">
          <div>
            <h2 id="bk-wizard-title">Add backends</h2>
            <p id="bk-wizard-desc" className="bk-wizard__subtitle">{stepSubtitle}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="btn btn-secondary btn-icon-only"
            onClick={onClose}
            aria-label="Close"
            disabled={busy}
          >
            <X size={18} />
          </button>
        </header>

        <Stepper step={step} />

        <div className="bk-wizard__body">
          {!isAdmin && (
            <p className="bk-wizard__alert" role="alert">
              Admin role required to save provider credentials and run discovery. You can browse providers; an admin must complete the flow.
            </p>
          )}

          {step === 0 && (
            <div className="bk-wizard__kinds" role="radiogroup" aria-label="Connection type">
              {[['hardware', 'Quantum hardware', 'A vendor QPU, on-prem controller or lab sensors'], ['software', 'Software platform or API', 'A cloud platform or your own discovery API']].map(([id, title, hint]) => (
                <button key={id} type="button" role="radio" aria-checked={kind === id} className={`bk-wizard__kind${kind === id ? ' is-selected' : ''}`} onClick={() => { setKind(id); setSelected(null); setFilter(''); }}>
                  <strong>{title}</strong>
                  <span>{hint}</span>
                </button>
              ))}
            </div>
          )}

          {step === 1 && providersLoading && (
            <BoneyardSkeleton layout="grid" />
          )}
          {step === 1 && !providersLoading && (
            <>
              <div className="bk-wizard__search">
                <input maxLength={100}
                  type="search"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Search providers…"
                  aria-label="Search providers"
                />
              </div>
              <div className="bk-wizard__list" role="listbox" aria-label="Providers">
                {filteredProviders.map((p) => {
                  const isSel = selected === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="option"
                      aria-selected={isSel}
                      className={`bk-wizard__provider${isSel ? ' is-selected' : ''}`}
                      onClick={() => { setSelected(p.id); setToken(''); setEndpoint(''); setExtra({}); setCredError(false); setMsg(null); }}
                    >
                      <span className="bk-wizard__provider-radio" aria-hidden>
                        <span className="bk-wizard__provider-radio-inner" />
                      </span>
                      <span className="bk-wizard__provider-main">
                        <span className="bk-wizard__provider-name">{p.name || p.display_name || p.id}</span>
                        <span className="bk-wizard__provider-id">{p.adapter === 'live' ? 'Discovers devices' : 'Stores key only · no discovery yet'}</span>
                      </span>
                      <span className="bk-wizard__provider-badges">
                        {p.id === 'rigetti_quantum' ? <span className="bk-wizard__badge bk-wizard__badge--muted">Token may be needed</span>
                          : p.is_configured ? <span className="bk-wizard__badge bk-wizard__badge--ok">Configured</span> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
              {providers.length === 0 && (
                <p className="bk-wizard__empty">No providers loaded. Check Admin → Integrations.</p>
              )}
              {providers.length > 0 && filteredProviders.length === 0 && (
                <p className="bk-wizard__empty">No providers match your search.</p>
              )}
            </>
          )}

          {step === 2 && provider && (
            <div className="bk-wizard__form">
              <p className="bk-wizard__intro">
                {isLive ? 'Saving also runs device discovery for this provider.' : 'This stores the credential. Device discovery is not available for this provider yet.'}
              </p>
              {provider.id === 'rigetti_quantum' && (
                <>
                  <dl className="bk-wizard__ways">
                    <dt>Rigetti cloud</dt>
                    <dd>Qubit, coupler and calibration data. Add a QCS access token if the check below is refused.</dd>
                    <dt>On-premises system</dt>
                    <dd>Your server admin points <code>RIGETTI_QCS_API_BASE</code> at the site endpoint, then run the check below.</dd>
                  </dl>
                  <RigettiConnectionCard />
                </>
              )}
              {tokenField && (
                <div className="bk-wizard__field">
                  <label htmlFor="bk-wizard-token">
                    {tokenField.label || 'Provider token'}
                    <input maxLength={128}
                      id="bk-wizard-token"
                      type="password"
                      autoComplete="off"
                      value={token}
                      aria-invalid={credError && tokenRequired ? 'true' : undefined}
                      aria-describedby="bk-wizard-token-hint"
                      onChange={(e) => { setToken(e.target.value); setCredError(false); }}
                      placeholder={provider.is_configured ? 'Leave blank to keep existing secret' : 'Paste provider token'}
                    />
                    <span id="bk-wizard-token-hint" className="bk-wizard__field-hint">
                      {tokenField.required === false || provider.is_configured
                        ? 'Optional. Leave blank to keep a saved secret or skip if the catalog is public.'
                        : 'Required for first-time setup. Sent once; never shown again.'}
                    </span>
                    {credError && tokenRequired && (
                      <span className="bk-wizard__field-error" role="alert">
                        {(tokenField.label || 'Provider token')} is required.
                      </span>
                    )}
                  </label>
                </div>
              )}
              {urlField && (
                <div className="bk-wizard__field">
                  <label htmlFor="bk-wizard-endpoint">
                    {urlField.label || 'Endpoint URL'}
                    <input maxLength={200}
                      id="bk-wizard-endpoint"
                      type="url"
                      value={endpoint}
                      aria-invalid={credError && (urlRequired || endpointProblem) ? 'true' : undefined}
                      onChange={(e) => { setEndpoint(e.target.value); setCredError(false); }}
                      placeholder={provider.endpoint_url || 'https://…'}
                    />
                    <span className="bk-wizard__field-hint">
                      {provider.id === 'custom_integration' ? 'Base address of your API.' : urlField.required === false ? 'Optional custom gateway URL.' : 'Controller URL for on-prem discovery.'}
                    </span>
                    {credError && endpointProblem ? (
                      <span className="bk-wizard__field-error" role="alert">{endpointProblem}</span>
                    ) : credError && urlRequired && (
                      <span className="bk-wizard__field-error" role="alert">
                        {(urlField.label || 'Endpoint URL')} is required.
                      </span>
                    )}
                  </label>
                </div>
              )}
              {extraFields.map((f) => (
                <div className="bk-wizard__field" key={f.key}>
                  <label htmlFor={`bk-wizard-${f.key}`}>
                    {f.label}
                    <input maxLength={128} id={`bk-wizard-${f.key}`} type={f.secret ? 'password' : 'text'} autoComplete="off" value={extra[f.key] || ''} aria-invalid={credError && missingExtra.includes(f) ? 'true' : undefined} onChange={(e) => { setExtra((x) => ({ ...x, [f.key]: e.target.value })); setCredError(false); }} />
                    {credError && missingExtra.includes(f) ? <span className="bk-wizard__field-error" role="alert">{f.label} is required.</span> : null}
                  </label>
                </div>
              ))}
              <ProviderData key={provider.id} provider={provider} endpoint={endpoint} token={token} />
              {msg && <p className={`bk-wizard__status bk-wizard__status--${msg.type === 'err' ? 'err' : 'ok'}`} role="status">{msg.text}</p>}
              {!tokenField && !urlField && (
                <p className="bk-wizard__intro">This provider has no credential fields in the catalog.</p>
              )}
            </div>
          )}

        </div>

        <footer className="bk-wizard__foot">
          {step > 0 ? (
            <button type="button" className="btn btn-secondary bk-wizard__foot-spacer" disabled={busy} onClick={() => { setCredError(false); setStep((s) => s - 1); }}>
              Back
            </button>
          ) : (
            <span className="bk-wizard__foot-spacer" />
          )}
          {step < 2 && (
            <button type="button" className="btn btn-primary" disabled={!isAdmin || (step === 0 ? !kind : !selected)} onClick={() => setStep((x) => x + 1)}>
              Continue
            </button>
          )}
          {step === 2 && (msg?.type === 'ok' ? (
            <button type="button" className="btn btn-primary" onClick={onClose}>Done</button>
          ) : (
            <button type="button" className="btn btn-primary" disabled={!isAdmin || busy} onClick={saveAndDiscover}>
              {busy ? (isLive ? 'Discovering…' : 'Saving…') : (isLive ? 'Save & discover' : 'Save credential')}
            </button>
          ))}
        </footer>
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
