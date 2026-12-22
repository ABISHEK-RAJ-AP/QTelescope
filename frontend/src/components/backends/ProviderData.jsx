import React, { useState } from 'react';
import { Check, Minus, CircleDashed, Sigma } from 'lucide-react';
import { api } from '../../services/api';
import './ProviderData.css';

const CHECKABLE = ['cdac_quantum', 'custom_integration'];
const STATUS = {
  yes: { icon: Check, text: 'Collected', tone: 'ok' },
  averages: { icon: Sigma, text: 'Device averages only', tone: 'part' },
  if_served: { icon: CircleDashed, text: 'If your API serves it', tone: 'part' },
  no: { icon: Minus, text: 'Not collected', tone: 'off' },
};

/** What a provider connection brings in. Site and custom APIs can also be tried before saving. */
export function ProviderData({ provider, endpoint, token }) {
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!provider?.data) return null;

  const check = async () => {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(await api.checkIntegration(provider.id, { endpoint_url: endpoint || undefined, token: token || undefined }));
    } catch (e) {
      setError(e.message || 'The check did not run.');
    } finally {
      setBusy(false);
    }
  };
  const found = result && Object.fromEntries(result.data.map((r) => [r.key, r]));
  const nothing = provider.data.every((d) => d.status === 'no');

  return (
    <section className="pd" aria-label={`Data from ${provider.name}`}>
      <header className="pd__head">
        <h4>{found ? 'What this address serves' : 'What you get'}</h4>
        {CHECKABLE.includes(provider.id) && (
          <button type="button" className="btn btn-secondary btn--xs" onClick={check} disabled={busy}>
            {busy ? 'Checking…' : 'Check connection'}
          </button>
        )}
      </header>
      {error && <p className="pd__note pd__note--err" role="alert">{error}</p>}
      {result && !result.reachable && <p className="pd__note pd__note--err" role="alert">Nothing answered at that address.</p>}
      {nothing ? (
        <p className="pd__note">
          {provider.id === 'facility_env'
            ? 'No devices. Send facility readings by REST, file or MQTT from the Environment page.'
            : 'Nothing yet. Only the credential is stored.'}
        </p>
      ) : (
        <ul className="pd__list">
          {provider.data.map((d) => {
            const hit = found?.[d.key];
            const s = hit
              ? (hit.served ? { icon: Check, text: `Served (${hit.count})`, tone: 'ok' } : { icon: Minus, text: 'Not served', tone: 'off' })
              : STATUS[d.status];
            const Icon = s.icon;
            return (
              <li key={d.key} className={`pd__row pd__row--${s.tone}`}>
                <Icon size={14} aria-hidden />
                <span className="pd__label">{d.label}</span>
                <span className="pd__status">{s.text}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
