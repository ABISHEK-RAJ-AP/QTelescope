import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Pencil, Copy, RotateCcw, Gauge } from 'lucide-react';
import { api } from '../../services/api';
import { TableEmpty } from '../../components/observability/EmptyState.jsx';
import { ConfirmDialog } from '../../components/observability/ConfirmDialog.jsx';
import { Toggle } from '../../components/ui/Toggle.jsx';
import { TEST_RULE_ID, FALLBACK_RULE_METRICS, OPERATORS, SEVERITIES, EMPTY_RULE, RULE_POLICY_HINT, errText, Notice, adminToast, Modal } from './adminShared.jsx';

/* ------------------------------- Rules ------------------------------- */
function fmtUs(v) {
  if (v == null || !Number.isFinite(Number(v))) return '—';
  const n = Number(v);
  return n >= 10_000 ? `${(n / 1000).toFixed(0)}k µs` : `${n} µs`;
}

export function Rules({ canEdit }) {
  const [backends, setBackends] = useState([]);
  const [selectedBackend, setSelectedBackend] = useState('');
  const [rules, setRules] = useState([]);
  const [rulesLoading, setRulesLoading] = useState(false);
  const [thresholds, setThresholds] = useState(null);
  const [copyFrom, setCopyFrom] = useState('');
  const [resetAsk, setResetAsk] = useState(false);
  const [copyAsk, setCopyAsk] = useState(false);
  const [showTestRules, setShowTestRules] = useState(false);
  const testRuleCount = useMemo(() => rules.filter((r) => TEST_RULE_ID.test(r.rule_id)).length, [rules]);
  const [purgeTestAsk, setPurgeTestAsk] = useState(false);
  const [purgingTest, setPurgingTest] = useState(false);
  const visibleRules = useMemo(
    () => (showTestRules ? rules : rules.filter((r) => !TEST_RULE_ID.test(r.rule_id))),
    [rules, showTestRules],
  );
  const [editing, setEditing] = useState(null); // {mode:'create'|'edit', orig, form}
  const [deleting, setDeleting] = useState(null);
  const [discardAsk, setDiscardAsk] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState(null);
  const [metricCatalog, setMetricCatalog] = useState({ metrics: FALLBACK_RULE_METRICS, operators: OPERATORS });
  const reason = canEdit ? undefined : 'Admin role required';

  useEffect(() => {
    api.getAlertRuleMetrics()
      .then((res) => {
        if (Array.isArray(res?.metrics) && res.metrics.length) {
          setMetricCatalog({
            metrics: res.metrics,
            operators: Array.isArray(res.operators) && res.operators.length ? res.operators : OPERATORS,
          });
        }
      })
      .catch(() => {});
  }, []);

  const metricByName = useMemo(
    () => Object.fromEntries((metricCatalog.metrics || []).map((m) => [m.metric_name, m])),
    [metricCatalog.metrics],
  );
  const operatorOptions = metricCatalog.operators?.length ? metricCatalog.operators : OPERATORS;
  const selectedMetricSpec = editing ? metricByName[editing.form.metric_name] : null;

  const reloadRules = useCallback(async (backendId) => {
    if (!backendId) {
      setRules([]);
      return;
    }
    setRulesLoading(true);
    try {
      const [rows, th] = await Promise.all([
        api.getAlertRules(backendId),
        api.getAlertThresholds(backendId),
      ]);
      setRules(Array.isArray(rows) ? rows : []);
      setThresholds(th);
    } catch {
      setRules([]);
      setThresholds(null);
    } finally {
      setRulesLoading(false);
    }
  }, []);

  useEffect(() => {
    api.getBackends().then((list) => {
      const items = Array.isArray(list) ? list : [];
      setBackends(items);
      setSelectedBackend((prev) => prev || (items[0]?.backend_id ?? ''));
    }).catch(() => setBackends([]));
  }, []);

  useEffect(() => {
    if (selectedBackend) reloadRules(selectedBackend);
  }, [selectedBackend, reloadRules]);

  const previewRow = useMemo(() => thresholds?.selected || thresholds?.backends?.find((b) => b.backend_id === selectedBackend) || null, [thresholds, selectedBackend]);
  const selectedMeta = useMemo(() => backends.find((b) => b.backend_id === selectedBackend), [backends, selectedBackend]);

  const open = (r) => {
    if (!selectedBackend) return;
    setFormErr(null);
    const createBaseline = { ...EMPTY_RULE, backend_id: selectedBackend };
    setEditing(r
      ? { mode: 'edit', orig: r, form: { ...r, threshold_value: String(r.threshold_value), description: r.description || '' } }
      : { mode: 'create', orig: createBaseline, form: { ...createBaseline } });
  };
  const validate = (f, mode) => {
    const e = {};
    if (mode === 'create' && f.rule_id) {
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(f.rule_id)) e.rule_id = 'Letters, digits, _ and - only (max 64)';
      else if (rules.some((r) => r.rule_id === f.rule_id)) e.rule_id = 'ID already exists';
    }
    if (f.threshold_value === '' || !Number.isFinite(Number(f.threshold_value))) e.threshold_value = 'Enter a number';
    else if (Number(f.threshold_value) < 0) e.threshold_value = 'Must be ≥ 0';
    return e;
  };
  const ruleFormSnapshot = (f) => JSON.stringify({
    ...f,
    threshold_value: String(f.threshold_value ?? ''),
    description: f.description || '',
    rule_id: f.rule_id || '',
  });
  const isDirty = editing && ruleFormSnapshot(editing.form) !== ruleFormSnapshot(editing.orig);
  const errs = editing ? validate(editing.form, editing.mode) : {};
  const setF = (p) => setEditing((s) => ({ ...s, form: { ...s.form, ...p } }));

  const submit = async (e) => {
    e.preventDefault();
    if (Object.keys(errs).length) return;
    setSaving(true); setFormErr(null);
    const body = { ...editing.form, threshold_value: Number(editing.form.threshold_value) };
    try {
      if (editing.mode === 'create') {
        if (!body.rule_id) delete body.rule_id;
        await api.createAlertRule(body);
      } else {
        const { rule_id, ...rest } = body;
        await api.updateAlertRule(rule_id, rest);
      }
      adminToast({ type: 'success', text: `Rule ${editing.mode === 'create' ? 'created' : 'updated'}.` });
      setEditing(null);
      await reloadRules(selectedBackend);
    } catch (er) {
      const msg = errText(er);
      setFormErr(msg);
      adminToast({ type: 'error', text: msg });
    } finally { setSaving(false); }
  };
  const toggle = async (r) => {
    try { await api.updateAlertRule(r.rule_id, { enabled: !r.enabled }); adminToast({ type: 'success', text: `${r.rule_id} ${r.enabled ? 'disabled' : 'enabled'}.` }); await reloadRules(selectedBackend); }
    catch (er) { adminToast({ type: 'error', text: `Toggle failed: ${errText(er)}` }); }
  };
  const doDelete = async () => {
    const id = deleting; setDeleting(null);
    try { await api.deleteAlertRule(id); adminToast({ type: 'success', text: `Rule ${id} deleted.` }); await reloadRules(selectedBackend); }
    catch (er) { adminToast({ type: 'error', text: `Delete failed: ${errText(er)}` }); }
  };

  const doCopyRules = async () => {
    if (!copyFrom || !selectedBackend || copyFrom === selectedBackend) return;
    setCopyAsk(false);
    try {
      const res = await api.copyAlertRules({ source_backend_id: copyFrom, target_backend_id: selectedBackend, replace: true });
      adminToast({ type: 'success', text: `Copied ${res.rules_copied ?? 0} rule(s) to this backend.` });
      setCopyFrom('');
      await reloadRules(selectedBackend);
    } catch (er) {
      adminToast({ type: 'error', text: `Copy failed: ${errText(er)}` });
    }
  };

  const doResetRules = async () => {
    setResetAsk(false);
    try {
      const res = await api.resetAlertRules(selectedBackend);
      adminToast({ type: 'success', text: `Reset ${res.rules_reset ?? 0} default rule(s).` });
      await reloadRules(selectedBackend);
    } catch (er) {
      adminToast({ type: 'error', text: `Reset failed: ${errText(er)}` });
    }
  };

  const purgeTestRules = async () => {
    const ids = rules.filter((r) => TEST_RULE_ID.test(r.rule_id)).map((r) => r.rule_id);
    if (!ids.length) return;
    setPurgingTest(true);
    try {
      const res = await Promise.allSettled(ids.map((id) => api.deleteAlertRule(id)));
      const ok = res.filter((r) => r.status === 'fulfilled').length;
      adminToast({ type: 'success', text: `Removed ${ok} test rule${ok === 1 ? '' : 's'}.` });
      await reloadRules(selectedBackend);
    } catch (er) {
      adminToast({ type: 'error', text: `Purge failed: ${errText(er)}` });
    } finally {
      setPurgingTest(false);
      setPurgeTestAsk(false);
    }
  };

  return (
    <>
      <div className="card" style={{ padding: 0 }} data-tour="page-admin-rules">
        <div className="admin-card-header-actions admin-pad">
          <div>
            <h3 className="admin-card-title" style={{ marginBottom: 2, display: 'flex', alignItems: 'center', gap: 8 }}>
              Alert rules
              <button type="button" className="admin-icon-hint" title={RULE_POLICY_HINT} aria-label="About alert rules">?</button>
            </h3>
            <p className="page-hint" style={{ margin: 0 }}>
              {selectedMeta ? `${selectedMeta.backend_name || selectedBackend}` : 'Select a backend'}
              {previewRow?.modality ? ` · ${previewRow.modality}` : selectedMeta?.qpu_modality ? ` · ${selectedMeta.qpu_modality}` : ''}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {testRuleCount > 0 && (
              <>
                <label className="admin-sub" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input type="checkbox" checked={showTestRules} onChange={(e) => setShowTestRules(e.target.checked)} />
                  Show test rules ({testRuleCount} hidden)
                </label>
                <button
                  type="button"
                  className="btn btn-secondary btn--xs"
                  disabled={!canEdit || purgingTest}
                  onClick={() => setPurgeTestAsk(true)}
                >
                  Delete test rules
                </button>
              </>
            )}
            <button type="button" className="btn btn-primary" disabled={!canEdit || !selectedBackend} title={reason} onClick={() => open(null)}><Plus size={14} /> Add rule</button>
          </div>
        </div>
        <div className="admin-pad" style={{ paddingTop: 0 }}>
          <div className="admin-rules-toolbar">
            <div className="admin-rules-toolbar__row">
              <label className="admin-field admin-rules-toolbar__backend">
                <span className="admin-input-label">Backend</span>
                <select
                  className="input-control"
                  value={selectedBackend}
                  onChange={(e) => setSelectedBackend(e.target.value)}
                  aria-label="Backend for alert rules"
                >
                  {!backends.length && <option value="">No backends</option>}
                  {backends.map((b) => (
                    <option key={b.backend_id} value={b.backend_id}>
                      {b.backend_name || b.backend_id}
                    </option>
                  ))}
                </select>
              </label>
              <div className="admin-rules-toolbar__actions" role="toolbar" aria-label="Rule maintenance">
                <div className="admin-rules-copy" aria-label="Copy rules from another backend">
                  <label className="admin-field admin-rules-copy__select">
                    <span className="admin-input-label">Copy rules from</span>
                    <select
                      className="input-control"
                      value={copyFrom}
                      disabled={!canEdit}
                      onChange={(e) => setCopyFrom(e.target.value)}
                      aria-label="Source backend to copy rules from"
                    >
                      <option value="">Choose backend…</option>
                      {backends.filter((b) => b.backend_id !== selectedBackend).map((b) => (
                        <option key={b.backend_id} value={b.backend_id}>{b.backend_name || b.backend_id}</option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={!canEdit || !copyFrom || !selectedBackend}
                    onClick={() => setCopyAsk(true)}
                  >
                    <Copy size={14} aria-hidden /> Apply copy
                  </button>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={!canEdit || !selectedBackend}
                  title={reason}
                  onClick={() => setResetAsk(true)}
                >
                  <RotateCcw size={14} aria-hidden /> Reset defaults
                </button>
              </div>
            </div>
          </div>
          {rulesLoading && <p className="admin-sub admin-pad" style={{ paddingTop: 0 }}>Loading rules…</p>}
          {previewRow?.effective && !rulesLoading && (
            <details className="admin-rules-limits admin-pad" style={{ paddingTop: 0 }} open>
              <summary><Gauge size={15} aria-hidden /> Effective modality limits</summary>
              <p className="admin-sub" style={{ margin: '0 0 10px' }}>
                Defaults for this backend&apos;s modality — individual rules may use different thresholds.
              </p>
              <dl className="admin-kv admin-rules-limits__kv">
                <div><dt>T1 minimum</dt><dd className="admin-mono">{fmtUs(previewRow.effective.t1_crit_us)}</dd></div>
                <div><dt>T2 minimum</dt><dd className="admin-mono">{fmtUs(previewRow.effective.t2_crit_us)}</dd></div>
                <div><dt>Queue backlog</dt><dd className="admin-mono">&gt; {previewRow.effective.queue_jobs} jobs</dd></div>
                <div><dt>Calibration age</dt><dd className="admin-mono">&gt; {previewRow.effective.calibration_age_hours} h</dd></div>
                <div><dt>Readout error</dt><dd className="admin-mono">&gt; {previewRow.effective.readout_error}</dd></div>
              </dl>
            </details>
          )}
        </div>
        <section className="admin-rules-section admin-pad" aria-label="Rules for selected backend">
          <h4 className="admin-rules-section__title">Configured rules</h4>
          {!rulesLoading && rules.length === 0 && (
            <TableEmpty as="block" title="No alert rules" message={selectedBackend ? 'Add a rule or reset defaults for this backend.' : 'Select a backend to view its alert rules.'} />
          )}
          <ul className="admin-rules-list" role="list">
            {visibleRules.map((r) => (
              <li key={r.rule_id} className="admin-rule-card">
                <div className="admin-rule-card__identity">
                  <strong className="admin-rule-card__name">{metricByName[r.metric_name]?.label || r.metric_name}</strong>
                  {r.description ? <p className="admin-sub admin-rule-card__desc">{r.description}</p> : null}
                  <span className="admin-mono admin-rule-card__id">{r.rule_id}</span>
                </div>
                <code className="admin-mono admin-rule-card__cond">{r.operator} {r.threshold_value} {metricByName[r.metric_name]?.unit || ''}</code>
                <span className={`badge ${r.severity === 'CRITICAL' ? 'badge-critical' : r.severity === 'WARNING' ? 'badge-warning' : 'badge-info'}`}>{r.severity}</span>
                <div className="admin-rule-card__toggle">
                  <Toggle checked={!!r.enabled} disabled={!canEdit} label={r.enabled ? 'On' : 'Off'} onChange={() => toggle(r)} />
                </div>
                <div className="admin-rule-card__actions">
                  <button type="button" className="btn btn-secondary btn-icon-only" disabled={!canEdit} title={reason || 'Edit rule'} aria-label={`Edit ${r.rule_id}`} onClick={() => open(r)}>
                    <Pencil size={15} aria-hidden />
                  </button>
                  <button type="button" className="admin-table-action-btn" disabled={!canEdit} title={reason || `Delete ${r.rule_id}`} aria-label={`Delete ${r.rule_id}`} onClick={() => setDeleting(r.rule_id)}>
                    <Trash2 size={15} aria-hidden />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {editing && (
        <Modal title={editing.mode === 'create' ? 'Add alert rule' : `Edit ${editing.orig.rule_id}`}
          onClose={() => { if (!isDirty) setEditing(null); else setDiscardAsk(true); }}>
          <form onSubmit={submit} className="admin-rule-form">
            {formErr && <Notice note={{ type: 'error', text: formErr }} />}
            {editing.mode === 'create' && (
              <label className="admin-field"><span className="admin-input-label">Rule ID (optional, auto if empty)</span>
                <input className="input-control" value={editing.form.rule_id} onChange={(e) => setF({ rule_id: e.target.value })} placeholder="rule_low_t1" aria-invalid={!!errs.rule_id} />
                {errs.rule_id && <span className="admin-field-error">{errs.rule_id}</span>}
              </label>
            )}
            <div className="admin-modal-grid-2">
              <label className="admin-field"><span className="admin-input-label">Metric</span>
                <select
                  className="input-control"
                  value={editing.form.metric_name}
                  onChange={(e) => {
                    const metric_name = e.target.value;
                    const spec = metricByName[metric_name];
                    setF({
                      metric_name,
                      ...(spec?.default_operator ? { operator: spec.default_operator } : {}),
                    });
                  }}
                >
                  {(metricCatalog.metrics || FALLBACK_RULE_METRICS).map((m) => (
                    <option key={m.metric_name} value={m.metric_name}>
                      {m.label}{m.unit ? ` (${m.unit})` : ''}
                    </option>
                  ))}
                </select></label>
              <label className="admin-field"><span className="admin-input-label">Operator</span>
                <select className="input-control" value={editing.form.operator} onChange={(e) => setF({ operator: e.target.value })}>
                  {operatorOptions.map((o) => <option key={o} value={o}>{o}</option>)}
                </select></label>
            </div>
            <div className="admin-modal-grid-2">
              <label className="admin-field">
                <span className="admin-input-label">
                  Threshold{selectedMetricSpec?.unit ? ` (${selectedMetricSpec.unit})` : ''}
                </span>
                <input type="number" step="any" className="input-control" value={editing.form.threshold_value} onChange={(e) => setF({ threshold_value: e.target.value })} aria-invalid={!!errs.threshold_value} />
                {selectedMetricSpec?.direction === 'low' && (
                  <span className="admin-sub">Fires when measured value is below this bound.</span>
                )}
                {selectedMetricSpec?.direction === 'high' && (
                  <span className="admin-sub">Fires when measured value is above this bound.</span>
                )}
                {errs.threshold_value && <span className="admin-field-error">{errs.threshold_value}</span>}
              </label>
              <label className="admin-field"><span className="admin-input-label">Severity</span>
                <select className="input-control" value={editing.form.severity} onChange={(e) => setF({ severity: e.target.value })}>
                  {SEVERITIES.map((s) => <option key={s}>{s}</option>)}
                </select></label>
            </div>
            <label className="admin-field"><span className="admin-input-label">Description (optional)</span>
              <input className="input-control" value={editing.form.description} onChange={(e) => setF({ description: e.target.value })} /></label>
            <Toggle checked={!!editing.form.enabled} label="Rule enabled" onChange={(v) => setF({ enabled: v })} />
            <div className="admin-modal-footer admin-modal-footer--inline">
              {isDirty && <span className="admin-dirty">Unsaved changes</span>}
              <button type="button" className="btn btn-secondary" onClick={() => { if (!isDirty) setEditing(null); else setDiscardAsk(true); }}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving || !isDirty || Object.keys(errs).length > 0}>{saving ? 'Saving…' : 'Save rule'}</button>
            </div>
          </form>
        </Modal>
      )}
      {copyAsk && (
        <ConfirmDialog
          dlg={{
            title: 'Copy alert rules?',
            body: `Replace all rules on ${selectedMeta?.backend_name || selectedBackend} with the set from ${backends.find((b) => b.backend_id === copyFrom)?.backend_name || copyFrom}.`,
            confirm: 'Copy rules',
            onConfirm: doCopyRules,
          }}
          onCancel={() => setCopyAsk(false)}
        />
      )}
      {resetAsk && (
        <ConfirmDialog
          dlg={{
            title: 'Reset to defaults?',
            body: `Restore modality default rules for ${selectedMeta?.backend_name || selectedBackend}. Custom rules on this backend will be removed.`,
            confirm: 'Reset',
            danger: true,
            onConfirm: doResetRules,
          }}
          onCancel={() => setResetAsk(false)}
        />
      )}
      {discardAsk && (
        <ConfirmDialog
          dlg={{
            title: 'Discard unsaved changes?',
            body: 'Your edits to this alert rule will be lost.',
            confirm: 'Discard',
            danger: true,
            onConfirm: () => { setDiscardAsk(false); setEditing(null); },
          }}
          onCancel={() => setDiscardAsk(false)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          danger
          dlg={{
            title: 'Delete alert rule?',
            body: `Rule ${deleting} will be permanently removed. This cannot be undone.`,
            confirm: 'Delete rule',
            onConfirm: doDelete,
          }}
          onCancel={() => setDeleting(null)}
        />
      )}
      {purgeTestAsk && (
        <ConfirmDialog
          danger
          dlg={{
            title: `Delete ${testRuleCount} test rule${testRuleCount === 1 ? '' : 's'}?`,
            body: 'Removes the automated test rules from this deployment.',
            confirm: 'Delete test rules',
            onConfirm: purgeTestRules,
          }}
          busy={purgingTest}
          onCancel={() => !purgingTest && setPurgeTestAsk(false)}
        />
      )}
    </>
  );
}
