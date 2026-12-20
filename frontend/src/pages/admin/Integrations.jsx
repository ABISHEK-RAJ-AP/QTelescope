import React, { useEffect, useMemo, useState } from 'react';
import { Save, RefreshCw, CheckCircle2, Eye, EyeOff, Compass, Pencil, ShieldCheck } from 'lucide-react';
import { markOnboardingPending } from '../../lib/onboardingState';
import { api } from '../../services/api';
import { RigettiConnectionCard } from '../../components/admin/RigettiConnectionCard.jsx';
import { FRESH_MS, fmtTime, errText, Stage, adminToast, Modal } from './adminShared.jsx';

/* --------------------------- Integrations --------------------------- */
export function Integrations({ providers, health, verification, setVerification, canEdit, reload, navigate }) {
  const [drafts, setDrafts] = useState({});
  const [reveal, setReveal] = useState({});
  const [savingId, setSavingId] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [discovery, setDiscovery] = useState(null);
  const [confirm, setConfirm] = useState(null); // provider id awaiting confirm
  const [editProvider, setEditProvider] = useState(null);
  const [ldap, setLdap] = useState(null);
  const [mockData, setMockData] = useState(false);

  useEffect(() => {
    api.getConfigStatus().then((s) => { setLdap(s?.ldap || { enabled: false }); setMockData(!!s?.enable_mock_data); }).catch(() => setLdap({ enabled: false }));
  }, []);

  const healthBy = useMemo(() => Object.fromEntries((health || []).map((h) => [h.provider_id, h])), [health]);
  const verBy = useMemo(() => Object.fromEntries((verification || []).map((v) => [v.provider_id, v])), [verification]);
  const reason = canEdit ? undefined : 'Admin role required';

  const runVerify = async () => {
    setVerifying(true);
    try {
      setVerification((await api.getAdapterVerification()).results || []);
      adminToast({ type: 'success', text: 'Verification complete.' });
    } catch (e) {
      adminToast({ type: 'error', text: `Verification failed: ${errText(e)}` });
    } finally {
      setVerifying(false);
    }
  };
  const runDiscovery = async () => {
    setDiscovering(true);
    setDiscovery(null);
    try {
      const d = await api.triggerAutoDiscovery();
      setDiscovery(d);
      adminToast({
        type: 'success',
        text: `Auto-discovery finished — ${d?.total_backends_discovered ?? 0} backend(s) synchronized.`,
      });
      await reload();
    } catch (e) {
      adminToast({ type: 'error', text: `Discovery failed: ${errText(e)}` });
    } finally {
      setDiscovering(false);
    }
  };

  const fieldVal = (p, f) => {
    const d = drafts[p.id] || {};
    if (f.in === 'extra') return d.extra?.[f.key] ?? p.public_fields?.[f.key] ?? '';
    if (f.in === 'endpoint_url') return d.endpoint_url ?? p.endpoint_url ?? p.public_fields?.endpoint_url ?? '';
    return d[f.in] ?? '';
  };
  const setField = (p, f, v) => setDrafts((prev) => {
    const cur = prev[p.id] || {};
    if (f.in === 'extra') return { ...prev, [p.id]: { ...cur, extra: { ...(cur.extra || {}), [f.key]: v } } };
    return { ...prev, [p.id]: { ...cur, [f.in]: v } };
  });
  const dirty = (p) => {
    const d = drafts[p.id];
    return !!d && (d.token || d.endpoint_url !== undefined || Object.keys(d.extra || {}).length > 0);
  };
  const errors = (p) => {
    const e = {};
    p.fields.forEach((f) => {
      const v = String(fieldVal(p, f) || '').trim();
      // secrets are never echoed back, so an empty secret on an already-configured provider means "keep"
      if (f.required !== false && !v && !(f.secret && p.is_configured)) e[f.key] = `${f.label} is required`;
      else if (f.in === 'endpoint_url' && v && !/^https?:\/\//i.test(v)) e[f.key] = 'Must start with http:// or https://';
      else if (f.secret && v && v.length < 8) e[f.key] = 'Looks too short for a credential';
    });
    return e;
  };
  const cancel = (p) => setDrafts((d) => { const n = { ...d }; delete n[p.id]; return n; });

  const save = async (p) => {
    const d = drafts[p.id] || {};
    setConfirm(null);
    setSavingId(p.id);
    try {
      const res = await api.saveCredentials(p.id, {
        token: d.token || undefined,
        endpoint_url: d.endpoint_url || p.endpoint_url || p.public_fields?.endpoint_url || undefined,
        extra: d.extra,
      });
      cancel(p);
      adminToast({ type: 'success', text: res.message || 'Credentials saved.' });
      await reload();
    } catch (e) {
      adminToast({ type: 'error', text: errText(e) });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <>
      <div className="card admin-toolbar-card">
        <div className="admin-toolbar-card__row">
          <div>
            <h3 className="admin-card-title" style={{ marginBottom: 2 }}>Provider status</h3>
            <p className="page-hint" style={{ margin: 0 }}>
              Live adapters poll telemetry. Run verification after saving credentials on the server.
            </p>
          </div>
          <div className="admin-actions">
            <button type="button" className="btn btn-secondary" onClick={runVerify} disabled={verifying || !canEdit} title={reason}>
              <ShieldCheck size={14} /> {verifying ? 'Verifying…' : 'Run live verification'}
            </button>
            <button type="button" className="btn btn-primary" onClick={runDiscovery} disabled={discovering || !canEdit} title={reason || 'Probe configured providers and sync backend catalog'}>
              <RefreshCw size={14} className={discovering ? 'spin-icon' : ''} /> {discovering ? 'Scanning…' : 'Auto-discover QPUs'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                try {
                  const u = JSON.parse(localStorage.getItem('quantum_user') || 'null');
                  if (u?.username) markOnboardingPending(u.username);
                } catch { /* ignore */ }
                navigate('/app/onboarding');
              }}
            >
              <Compass size={14} /> Platform setup
            </button>
          </div>
        </div>
        {discovery && !discovery.error && (
              <div className="admin-discovery-results">
                <div className="admin-discovery-status-line"><CheckCircle2 size={16} /> {discovery.total_backends_discovered || 0} backend(s) synchronized</div>
                <div className="admin-discovery-grid">
                  {discovery.providers?.map((p) => (
                    <div key={p.provider_name} className="admin-discovery-provider-chip">
                      <div className="admin-discovery-chip-name">{p.provider_name}</div>
                      <div className="admin-discovery-chip-backends"><strong>{p.backends_detected} QPUs</strong> {p.backend_names?.join(', ')}</div>
                    </div>
                  ))}
                </div>
              </div>
        )}
      </div>

      <RigettiConnectionCard />

      {ldap?.enabled && (
        <div className="card admin-pad" style={{ marginBottom: 14 }}>
          <h3 className="admin-card-title">Directory login (LDAP)</h3>
          <p className="page-hint">
            Bind against <strong>{ldap.host}</strong> ({ldap.mode}
            {ldap.library ? '' : ' — ldap3 missing'}). Default role {ldap.default_role}. Local accounts tried first.
          </p>
        </div>
      )}

      <div className="card" style={{ padding: 0 }} data-tour="page-admin-providers">
        <div className="table-container" style={{ border: 'none' }}>
          <table className="custom-table admin-table">
            <thead>
              <tr>
                <th>Provider</th><th>Adapter</th><th>Credentials</th><th>Connection</th><th>Telemetry</th><th style={{ textAlign: 'right' }}>Configure</th>
              </tr>
            </thead>
            <tbody>
              {providers.filter((p) => p.adapter === 'live' || p.adapter_status === 'LIVE').map((p) => {
                const live = p.adapter === 'live' || p.adapter_status === 'LIVE';
                const v = verBy[p.id];
                const h = healthBy[p.id];
                const flowing = h?.last_success_at ? Date.now() - new Date(h.last_success_at).getTime() < FRESH_MS : (h ? false : null);
                const conn = !live ? null : v ? (v.skipped ? null : !!v.verified) : null;
                return (
                  <React.Fragment key={p.id}>
                    <tr>
                      <td><strong>{p.name}</strong><div className="admin-sub">{p.vendor} · {p.modality}</div></td>
                      <td><Stage ok={live} label={live ? 'Implemented' : 'Stub only'} title={live ? 'Polling adapter exists' : 'Credentials are stored but no poll adapter is installed'} /></td>
                      <td>
                        <Stage
                          ok={p.is_configured || p.credential_optional}
                          label={
                            p.credential_optional && !p.is_configured
                              ? 'Optional'
                              : p.is_configured
                                ? 'Configured'
                                : 'Not set'
                          }
                          title={
                            p.credential_optional
                              ? 'Public or optional credential — adapter can run without stored secrets'
                              : undefined
                          }
                        />
                      </td>
                      <td>
                        <Stage
                          ok={conn}
                          label={!live ? 'N/A' : v ? (v.skipped ? 'Not testable' : v.verified ? 'Verified' : 'Failed') : 'Not run'}
                          title={v?.skipped ? v.reason : (v?.truth_title || p.truth_title || p.truth_help)}
                        />
                      </td>
                      <td>
                        <Stage ok={flowing} label={flowing ? (mockData ? 'Flowing (mock mode)' : 'Flowing') : h ? 'Stale / failing' : 'No runs'} title={h ? `Last run ${fmtTime(h.last_run_at)} · last success ${fmtTime(h.last_success_at)}` : 'No collector run recorded'} />
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button type="button" className="btn btn-secondary btn--xs" onClick={() => setEditProvider(p)} disabled={!canEdit} title={reason}>
                          <Pencil size={12} /> Edit
                        </button>
                      </td>
                    </tr>
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {editProvider && (
        <Modal title={`Configure ${editProvider.name}`} onClose={() => { setEditProvider(null); cancel(editProvider); }}
          footer={(
            <>
              <button type="button" className="btn btn-secondary" onClick={() => { setEditProvider(null); cancel(editProvider); }}>Close</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!canEdit || !dirty(editProvider) || Object.keys(errors(editProvider)).length > 0 || savingId === editProvider.id}
                onClick={() => setConfirm(editProvider.id)}
              >
                <Save size={14} /> Save credentials
              </button>
            </>
          )}
        >
          <form className="admin-cred-form" onSubmit={(e) => { e.preventDefault(); if (!Object.keys(errors(editProvider)).length) setConfirm(editProvider.id); }}>
            <div className="page-hint admin-cred-intro" style={{ margin: 0 }}>
              <p>{editProvider.truth_help}</p>
              <p>Leave secret fields blank to keep values already stored on the server.</p>
              {(editProvider.adapter === 'live' || editProvider.adapter_status === 'LIVE') ? (
                <p>Saving runs a connection check and one telemetry collection pass.</p>
              ) : (
                <p>This provider stores credentials only; no live poll adapter is installed.</p>
              )}
            </div>
            <div className="admin-cred-fields">
              {editProvider.fields.map((f) => {
                const err = dirty(editProvider) ? errors(editProvider)[f.key] : null;
                return (
                  <label key={f.key} className="admin-field">
                    <span className="admin-input-label">{f.label}{f.required === false ? ' (optional)' : ''}</span>
                    <span className="admin-input-wrapper">
                      <input
                        type={f.secret && !reveal[`${editProvider.id}.${f.key}`] ? 'password' : 'text'}
                        className="input-control admin-input-field"
                        value={fieldVal(editProvider, f)}
                        placeholder={f.secret && editProvider.is_configured ? '•••••••• (saved)' : f.label}
                        autoComplete="off"
                        disabled={!canEdit}
                        aria-invalid={!!err}
                        onChange={(e) => setField(editProvider, f, e.target.value)}
                      />
                      {f.secret && (
                        <button type="button" className="admin-input-toggle-btn" aria-label="Toggle visibility" onClick={() => setReveal((r) => ({ ...r, [`${editProvider.id}.${f.key}`]: !r[`${editProvider.id}.${f.key}`] }))}>
                          {reveal[`${editProvider.id}.${f.key}`] ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      )}
                    </span>
                    {err && <span className="admin-field-error">{err}</span>}
                  </label>
                );
              })}
            </div>
          </form>
        </Modal>
      )}

      {confirm && (
        <Modal title="Save credentials" onClose={() => setConfirm(null)}
          footer={<><button type="button" className="btn btn-secondary" onClick={() => setConfirm(null)}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={() => { save(providers.find((x) => x.id === confirm)); setEditProvider(null); }}>Save credentials</button></>}>
          <p>Overwrites stored credentials for <strong>{providers.find((x) => x.id === confirm)?.name}</strong>. Live adapters validate the secret with the vendor and trigger telemetry collection immediately.</p>
        </Modal>
      )}
    </>
  );
}
