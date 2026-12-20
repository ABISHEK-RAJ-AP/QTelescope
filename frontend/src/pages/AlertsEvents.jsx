import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUp, ArrowDown, Eye, CheckCircle2 } from 'lucide-react';

import { PageRefreshCluster } from '../components/ui/PageRefreshCluster.jsx';
import { OpsMonthCalendar } from '../components/observability/OpsMonthCalendar.jsx';
import { usePageActions } from '../context/PageActionsContext.jsx';
import { useAlertsSummary } from '../context/AlertsSummaryContext.jsx';
import { api } from '../services/api';
import { BoneyardSkeleton } from '../components/ui/Skeleton';
import { AnimatedNumber } from '../components/ui/AnimatedNumber.jsx';
import { useDebouncedValue } from '../hooks/useDebouncedValue.js';

import { ErrorState } from '../components/observability/ErrorState.jsx';
import { ConfirmDialog } from '../components/observability/ConfirmDialog.jsx';
export { ConfirmDialog } from '../components/observability/ConfirmDialog.jsx';
import { useAppScope } from '../hooks/useAppScope.js';
import { buildBackendDetailsLocation } from '../lib/investigationLinks.js';

import { dropAlertsCoveredByIncidents, toMs, qubitOf } from './opsHelpers.js';
import { notifyError, notifyOperatorNotice, notifySuccess } from '../lib/toast.js';
import { removeOperatorNotice } from '../lib/operatorNotices.js';
import { sortCopy } from '../lib/sortCopy.js';
import { ScopeBanner } from '../components/ds/ScopeBanner.jsx';
import { usePermissions } from '../hooks/usePermissions.js';
import { QtECharts } from '../components/observability/QtECharts.jsx';
import { getChartSemanticColors } from '../components/observability/chartTheme.js';
import { parseIncidentTitle } from '../lib/incidentUi.js';

import { CollapsibleSection } from '../components/observability/CollapsibleSection.jsx';
import { DiscussionModal } from '../components/observability/DiscussionModal.jsx';

import { formatBackendTitle } from '../lib/displayLabels.js';
import { STATUSES, groupAlerts, SORTS } from './alerts/alertsHelpers.js';

import { AlertDrawer } from './alerts/AlertDrawer.jsx';
import { IncidentDrawer } from './alerts/IncidentDrawer.jsx';
import './AlertsEvents.css';

const FETCH_LIMIT = 500; // API max for /alerts
const PAGE_SIZE = 20;

const CHILD_PAGE = 12;
import { IncidentsPanel } from './alerts/IncidentsPanel.jsx';
import { AlertListPanel } from './alerts/AlertListPanel.jsx';
import { AlertSummaryPanel } from './alerts/AlertSummaryPanel.jsx';
export const AlertsEvents = ({ view = 'alerts', onViewChange, onOpenIncident, onOpenAlertWorkspace, currentUser }) => {
  const nav = useNavigate();
  const perms = usePermissions(currentUser);
  const {
    backend: scopeBackend,
    alertId: scopeAlert,
    severity: scopeSeverity,
    status: scopeStatus,
    setBackend,
    setAlertId,
    setSeverity,
    setStatus,
  } = useAppScope();
  const { setActions, clearActions } = usePageActions();
  const {
    summary: alertSummary,
    activeCount,
    criticalCount,
    refreshSummary,
    invalidateSummary,
  } = useAlertsSummary();
  const [alerts, setAlerts] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastRefresh, setLastRefresh] = useState(null);

  const [sevF, setSevF] = useState('ALL');
  const [statusF, setStatusF] = useState('ACTIVE');
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 300);
  const [grouped, setGrouped] = useState(true); // collapse repeats of one rule on one backend (e.g. 100 qubits)
  const [sort, setSort] = useState({ key: 'severity', dir: 'asc' });
  const [expanded, setExpanded] = useState(() => new Set());
  const [page, setPage] = useState(1);
  const [childPage, setChildPage] = useState({});
  const [incPage, setIncPage] = useState(1);
  const [incQuery, setIncQuery] = useState('');
  const [drawerId, setDrawerId] = useState(null);
  const [incDrawerId, setIncDrawerId] = useState(null);
  const stopRow = (e) => e.stopPropagation();
  const openAlert = useCallback((id) => {
    setDrawerId(id);
    setAlertId(id);
  }, [setAlertId]);
  const openIncident = useCallback((id) => {
    if (onOpenIncident) onOpenIncident(id);
    else setIncDrawerId(id);
  }, [onOpenIncident]);
  const [dlg, setDlg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [incCommentBusy, setIncCommentBusy] = useState(false);
  const [listLayout, setListLayout] = useState('table');
  const [incLayout, setIncLayout] = useState('table');
  const [alertDetail, setAlertDetail] = useState(null);
  const [alertCommentBusy, setAlertCommentBusy] = useState(false);
  const [alertDiscOpen, setAlertDiscOpen] = useState(false);
  const [incDiscOpen, setIncDiscOpen] = useState(false);
  const [hasMoreAlerts, setHasMoreAlerts] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [registryIds, setRegistryIds] = useState(null);

  const applySevF = useCallback((v) => {
    setSevF(v);
    setSeverity(v === 'ALL' ? '' : v);
  }, [setSeverity]);

  const applyStatusF = useCallback((v) => {
    setStatusF(v);
    setStatus(v === 'ALL' ? '' : v);
  }, [setStatus]);

  useEffect(() => {
    if (scopeSeverity) setSevF(scopeSeverity);
  }, [scopeSeverity]);

  useEffect(() => {
    if (scopeStatus) setStatusF(scopeStatus);
  }, [scopeStatus]);

  const load = useCallback(async () => {
    try {
      const [a, i, bs] = await Promise.all([
        api.getAlerts(null, null, { limit: FETCH_LIMIT, offset: 0 }),
        api.getIncidents().catch(() => null),
        api.getBackends().catch(() => []),
      ]);
      await refreshSummary({ force: true }).catch(() => null);
      setAlerts(a || []);
      setRegistryIds(new Set((bs || []).map((b) => b.backend_id)));
      setHasMoreAlerts((a || []).length >= FETCH_LIMIT);
      setIncidents(i || []);
      setError(null);
      setLastRefresh(new Date());
    } catch (e) {
      setError(e?.message || 'Request failed');
    } finally {
      setLoading(false);
    }
  }, [refreshSummary]);

  const loadMoreAlerts = useCallback(async () => {
    if (loadingMore || !hasMoreAlerts) return;
    setLoadingMore(true);
    try {
      const batch = await api.getAlerts(null, null, { limit: FETCH_LIMIT, offset: alerts.length });
      const next = batch || [];
      setAlerts((prev) => [...prev, ...next]);
      setHasMoreAlerts(next.length >= FETCH_LIMIT);
    } catch (e) {
      notifyError(e?.message || 'Could not load older alerts');
    } finally {
      setLoadingMore(false);
    }
  }, [alerts.length, hasMoreAlerts, loadingMore]);

  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);
  useEffect(() => {
    setActions(<PageRefreshCluster onClick={load} lastRefreshAt={lastRefresh} label="Refresh alerts" />);
    return () => clearActions();
  }, [load, lastRefresh, setActions, clearActions]);
  useEffect(() => { setPage(1); setChildPage({}); }, [sevF, statusF, debouncedQuery, scopeBackend, grouped]);
  useEffect(() => {
    if (view !== 'alerts') {
      setDrawerId(null);
      return;
    }
    if (scopeAlert) setDrawerId(scopeAlert);
  }, [scopeAlert, view]);
  useEffect(() => {
    if (error && (alerts.length || incidents.length)) {
      notifyError(`Refresh failed: ${error}`, { toastId: 'alerts-load' });
    }
  }, [error, alerts.length, incidents.length]);

  const backends = useMemo(
    () => sortCopy([...new Set(alerts.map((a) => a.backend_id).filter(Boolean))]),
    [alerts],
  );

  const orphanBackends = useMemo(() => {
    if (!registryIds?.size) return [];
    const s = new Set();
    alerts.forEach((a) => {
      if (a.backend_id && !registryIds.has(a.backend_id)) s.add(a.backend_id);
    });
    return sortCopy([...s]);
  }, [alerts, registryIds]);

  // ---- counts (source of truth: full /alerts list) ----
  const stats = useMemo(() => {
    const m = {};
    alerts.forEach((a) => { m[`${a.severity}|${a.status}`] = (m[`${a.severity}|${a.status}`] || 0) + 1; });
    const active = alerts.filter((a) => a.status === 'ACTIVE');
    const byBackend = {};
    active.forEach((a) => {
      const b = byBackend[a.backend_id] || (byBackend[a.backend_id] = { id: a.backend_id, CRITICAL: 0, WARNING: 0, INFO: 0, total: 0 });
      b[a.severity] = (b[a.severity] || 0) + 1; b.total += 1;
    });
    return { m, active: active.length, byBackend: Object.values(byBackend).sort((a, b) => b.total - a.total) };
  }, [alerts]);


  const trendOption = useMemo(() => {
    const sem = getChartSemanticColors();
    const hours = 24;
    const now = Date.now();
    const labels = [];
    const crit = [];
    const warn = [];
    for (let i = hours - 1; i >= 0; i -= 1) {
      const end = now - i * 3600000;
      const start = end - 3600000;
      const d = new Date(end);
      labels.push(`${String(d.getHours()).padStart(2, '0')}:00`);
      let c = 0;
      let w = 0;
      alerts.forEach((a) => {
        const t = toMs(a.detected_at);
        if (t == null || t < start || t >= end) return;
        if (a.severity === 'CRITICAL') c += 1;
        else if (a.severity === 'WARNING') w += 1;
      });
      crit.push(c);
      warn.push(w);
    }
    return {
      grid: { left: 48, right: 16, top: 32, bottom: 28 },
      tooltip: { trigger: 'axis' },
      legend: { data: ['Critical', 'Warning'], top: 0, textStyle: { fontSize: 11 } },
      xAxis: { type: 'category', data: labels, axisLabel: { fontSize: 10, interval: 3 } },
      yAxis: { type: 'value', minInterval: 1, axisLabel: { fontSize: 10 } },
      series: [
        { name: 'Critical', type: 'bar', stack: 'alerts', data: crit, itemStyle: { color: sem.critical } },
        { name: 'Warning', type: 'bar', stack: 'alerts', data: warn, itemStyle: { color: sem.warn } },
      ],
    };
  }, [alerts]);

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return alerts.filter((a) => (
      (sevF === 'ALL' || a.severity === sevF)
      && (statusF === 'ALL' || a.status === statusF)
      && (!scopeBackend || a.backend_id === scopeBackend)
      && (!q || [a.alert_id, a.message, a.alert_type, a.backend_id, a.resource_id].some((f) => String(f || '').toLowerCase().includes(q)))
    ));
  }, [alerts, sevF, statusF, scopeBackend, debouncedQuery]);

  const rows = useMemo(() => {
    const cmp = SORTS[sort.key];
    const r = groupAlerts(filtered, grouped).sort(cmp);
    return sort.dir === 'desc' ? r.reverse() : r;
  }, [filtered, grouped, sort]);

  const filtersActive = sevF !== 'ALL' || statusF !== 'ACTIVE' || scopeBackend || debouncedQuery.trim();
  const listScope = alertSummary?.list_scope;
  const listCountLabel = useMemo(() => {
    const n = filtered.length;
    const loaded = alerts.length;
    const suffix = listScope?.total_in_db != null && loaded < listScope.total_in_db
      ? ` · loaded ${loaded} newest`
      : '';
    return `${n} matching${suffix}`;
  }, [filtered.length, alerts.length, listScope?.total_in_db]);

  const alertListScopeBanner = useMemo(() => {
    if (!listScope) return null;
    const limit = listScope.limit_default ?? 500;
    const stored = listScope.total_in_db ?? alertSummary?.stored;
    const activeDb = listScope.total_active ?? activeCount;
    return {
      limit,
      stored,
      activeDb,
      loaded: alerts.length,
    };
  }, [listScope, alertSummary?.stored, activeCount, alerts.length]);

  const orphanNoticeBody = useMemo(() => {
    if (!orphanBackends.length) return '';
    const names = orphanBackends.slice(0, 2).map((id) => formatBackendTitle({ backend_id: id })).join(', ');
    const extra = orphanBackends.length > 2 ? ` +${orphanBackends.length - 2}` : '';
    return `${names}${extra}: open alerts reference a backend not in the registry. Run discovery or add the processor in Integrations.`;
  }, [orphanBackends]);

  useEffect(() => {
    if (view !== 'alerts') return;
    if (!orphanNoticeBody) {
      // only once data has loaded: an empty list during loading proves nothing
      if (registryIds?.size && alerts.length) removeOperatorNotice('alerts-orphan-backend');
      return;
    }
    notifyOperatorNotice({
      id: 'alerts-orphan-backend',
      title: 'Registry gap',
      body: orphanNoticeBody,
      variant: 'warn',
      actions: [
        { id: 'integrations', label: 'Integrations', href: '/app/admin/integrations' },
        { id: 'dismiss', label: 'Dismiss', dismiss: true },
      ],
    });
  }, [view, orphanNoticeBody, registryIds, alerts.length]);

  useEffect(() => {
    if (view !== 'alerts' || activeCount == null || !filtersActive || filtered.length === activeCount) return;
    notifyOperatorNotice({
      id: 'alerts-scope',
      title: 'Scope',
      body: `${activeCount} active fleet-wide; this list shows ${filtered.length} with current filters.`,
      variant: 'info',
      actions: [{ id: 'dismiss', label: 'Dismiss', dismiss: true }],
      showToast: false,
    });
  }, [view, activeCount, filtersActive, filtered.length]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const curPage = Math.min(page, pages);
  const pageRows = rows.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE);

  const alertById = useMemo(() => new Map(alerts.map((a) => [a.alert_id, a])), [alerts]);
  const drawerAlert = drawerId ? alertById.get(drawerId) : null;
  const openInc = incDrawerId ? incidents.find((i) => i.incident_id === incDrawerId) : null;

  useEffect(() => {
    if (!drawerId) {
      setAlertDetail(null);
      setAlertDiscOpen(false);
      return undefined;
    }
    let cancelled = false;
    api.getAlert(drawerId).then((d) => { if (!cancelled) setAlertDetail(d); }).catch(() => {
      if (!cancelled) setAlertDetail(null);
    });
    return () => { cancelled = true; };
  }, [drawerId]);

  const calTitle = view === 'incidents' ? 'Incident calendar' : 'Alerts and incidents';

  const calEvents = useMemo(() => {
    const alertEv = filtered.map((a) => ({
      id: a.alert_id,
      at: a.detected_at,
      title: `${a.backend_id} ${a.alert_type}`,
      subtitle: qubitOf(a) || a.alert_id,
      groupKey: `alert|${a.backend_id}|${a.alert_type}`,
      kind: 'Alert',
      alertType: a.alert_type,
      backendId: a.backend_id,
      severity: a.severity,
      status: a.status,
      open: () => openAlert(a.alert_id),
    }));
    const incEv = incidents.map((inc) => ({
      id: inc.incident_id,
      at: inc.first_detected_at || inc.created_at,
      title: inc.title || inc.incident_id,
      subtitle: inc.incident_id,
      groupKey: `incident|${inc.incident_id}`,
      kind: 'Incident',
      backendId: inc.backend_id,
      severity: inc.severity,
      status: inc.status,
      open: () => {
        if (onOpenIncident) onOpenIncident(inc.incident_id);
        else openIncident(inc.incident_id);
      },
    }));
    return view === 'incidents' ? incEv : dropAlertsCoveredByIncidents([...alertEv, ...incEv]);
  }, [filtered, incidents, view, openAlert, openIncident, onOpenIncident]);
  const relatedIncident = (a) => incidents.find((i) => i.backend_id === a.backend_id && String(i.title).endsWith(a.alert_type));

  const toggleSort = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'count' || key === 'latest' ? 'desc' : 'asc' }));
  const sortTh = (k, children) => (
    <th key={k} aria-sort={sort.key === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="al-sort" onClick={() => toggleSort(k)}>
        {children}{sort.key === k && (sort.dir === 'asc' ? <ArrowUp size={12} aria-hidden /> : <ArrowDown size={12} aria-hidden />)}
      </button>
    </th>
  );

  // ---- actions ----
  const patchAlerts = useCallback((items, patch) => {
    const ids = new Set(items.map((a) => a.alert_id));
    setAlerts((prev) => prev.map((a) => (ids.has(a.alert_id) ? { ...a, ...patch(a) } : a)));
  }, []);

  const run = async (fn, okMsg, { optimistic } = {}) => {
    setBusy(true);
    let rollback = null;
    if (optimistic) {
      const snapshot = alerts;
      rollback = () => setAlerts(snapshot);
      optimistic.apply();
    }
    try {
      const res = await fn();
      notifySuccess(typeof okMsg === 'function' ? okMsg(res) : okMsg);
      invalidateSummary();
      await Promise.all([load(), refreshSummary({ force: true }).catch(() => null)]);
    } catch (e) {
      if (rollback) rollback();
      notifyError(e?.message || String(e));
    } finally {
      setBusy(false);
      setDlg(null);
    }
  };

  const actorName = currentUser?.username || currentUser?.full_name || 'operator';

  const bulk = (verb, items) => {
    const isAck = verb === 'acknowledge';
    setDlg({
      title: `${isAck ? 'Acknowledge' : 'Resolve'} ${items.length} alert${items.length === 1 ? '' : 's'}?`,
      body: isAck
        ? 'Marks them ACKNOWLEDGED under your name. They stay open until the condition clears.'
        : 'Marks them RESOLVED. Alerts may re-fire on the next collection cycle if still out of threshold.',
      confirm: isAck ? 'Acknowledge' : 'Resolve',
      danger: !isAck,
      input: 'Comment (optional)',
      defaultText: '',
      required: false,
      onConfirm: (text) => run(async () => {
        const comment = (text || '').trim();
        const res = await Promise.allSettled(items.map((a) => (
          isAck
            ? api.acknowledgeAlert(a.alert_id, { acknowledged_by: actorName, comment: comment || undefined })
            : api.resolveAlert(a.alert_id, comment)
        )));
        const failed = res.filter((r) => r.status === 'rejected');
        if (failed.length === res.length) throw new Error(failed[0].reason?.message || 'All requests failed');
        return { ok: res.length - failed.length, failed: failed.length };
      }, (r) => ({
        app: 'Alerts',
        title: isAck ? 'Acknowledged' : 'Resolved',
        body: `${r.ok} alert${r.ok === 1 ? '' : 's'} updated${r.failed ? ` · ${r.failed} failed` : ''}`,
      }), {
        optimistic: {
          apply: () => patchAlerts(items, () => (isAck
            ? { status: 'ACKNOWLEDGED', acknowledged_by: actorName }
            : { status: 'RESOLVED', resolved_at: new Date().toISOString() })),
        },
      }),
    });
  };

  const incAction = (inc, kind) => {
    const cfg = {
      acknowledge: {
        title: 'Acknowledge incident?',
        body: inc.title,
        confirm: 'Acknowledge',
        input: 'Comment (optional)',
        defaultText: '',
        required: false,
        fn: (t) => api.acknowledgeIncident(inc.incident_id, {
          acknowledged_by: actorName,
          comment: (t || '').trim() || undefined,
        }),
        ok: 'Incident acknowledged.',
      },
      investigate: { title: 'Start investigating?', body: inc.title, confirm: 'Investigate', fn: () => api.investigateIncident(inc.incident_id), ok: 'Incident marked as under investigation.' },
      resolve: {
        title: 'Resolve incident?',
        body: `${inc.title} — closes the incident record. Linked alerts are not auto-resolved.`,
        confirm: 'Resolve',
        danger: true,
        input: 'Resolution notes (optional)',
        defaultText: '',
        required: false,
        fn: (t) => api.resolveIncident(inc.incident_id, t),
        ok: 'Incident resolved.',
      },
      comment: { title: 'Add comment', body: inc.title, confirm: 'Post comment', input: 'Comment', required: true, fn: (t) => api.addIncidentComment(inc.incident_id, t.trim()), ok: 'Comment added.' },
    }[kind];
    setDlg({ ...cfg, onConfirm: (t) => run(() => cfg.fn(t), cfg.ok) });
  };

  const openBackend = useCallback((id) => {
    if (!id) return;
    const { pathname, search } = buildBackendDetailsLocation(id, 'overview');
    nav({ pathname, search });
  }, [nav]);
  const clearFilters = () => {
    setSevF('ALL');
    setStatusF('ALL');
    setQuery('');
    setBackend('');
    setSeverity('');
    setStatus('');
  };

  const toggleBackendFilter = useCallback((id) => {
    setBackend(scopeBackend === id ? '' : id);
  }, [scopeBackend, setBackend]);
  const toggleExpand = (k) => setExpanded((s) => {
    const n = new Set(s);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    return n;
  });
  const filteredIncidents = useMemo(() => {
    const q = incQuery.trim().toLowerCase();
    if (!q) return incidents;
    return incidents.filter((inc) => {
      const { backendLabel, rule } = parseIncidentTitle(inc.title);
      const hay = [
        inc.incident_id, inc.backend_id, backendLabel, rule,
        inc.status, inc.severity, inc.owner, inc.acknowledged_by, inc.title,
      ].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [incidents, incQuery]);

  const incPages = Math.max(1, Math.ceil(filteredIncidents.length / PAGE_SIZE));
  const incCur = Math.min(incPage, incPages);
  const incRows = filteredIncidents.slice((incCur - 1) * PAGE_SIZE, incCur * PAGE_SIZE);

  useEffect(() => setIncPage(1), [incQuery, incLayout]);
  const closeDrawer = useCallback(() => { setDrawerId(null); if (scopeAlert) setAlertId(''); }, [scopeAlert, setAlertId]);

  if (loading) return <BoneyardSkeleton layout="alerts" />;
  if (error && !alerts.length && !incidents.length) return <ErrorState message={error} onRetry={load} />;

  const sevTotal = (s) => STATUSES.reduce((n, st) => n + (stats.m[`${s}|${st}`] || 0), 0);
  const openIncidents = incidents.filter((i) => i.status !== 'RESOLVED');
  const openCritInc = openIncidents.filter((i) => i.severity === 'CRITICAL').length;
  const unassignedInc = openIncidents.filter((i) => !i.owner && !i.acknowledged_by).length;

  const rowActions = (a, { compact = false } = {}) => (
    <>
      {a.status === 'ACTIVE' && perms.canAckAlerts && (
        <button
          type="button"
          className={compact ? 'al-icon-btn' : 'btn btn-secondary btn--xs'}
          title="Acknowledge"
          aria-label="Acknowledge"
          onClick={() => bulk('acknowledge', [a])}
        >
          {compact ? <Eye size={16} aria-hidden /> : 'Ack'}
        </button>
      )}
      {a.status !== 'RESOLVED' && perms.canResolveAlerts && (
        <button
          type="button"
          className={compact ? 'al-icon-btn al-icon-btn--primary' : 'btn btn-secondary btn--xs'}
          title="Resolve"
          aria-label="Resolve"
          onClick={() => bulk('resolve', [a])}
        >
          {compact ? <CheckCircle2 size={16} aria-hidden /> : 'Resolve'}
        </button>
      )}
    </>
  );

  const incActions = (inc) => (
    <>
      {inc.status === 'OPEN' && perms.canManageIncidents && (
        <button type="button" className="btn btn-secondary btn--xs" onClick={() => incAction(inc, 'acknowledge')}>Ack</button>
      )}
      {inc.status === 'ACKNOWLEDGED' && perms.canManageIncidents && (
        <button type="button" className="btn btn-secondary btn--xs" onClick={() => incAction(inc, 'investigate')}>Investigate</button>
      )}
      {inc.status !== 'RESOLVED' && perms.canResolveIncidents && (
        <button type="button" className="btn btn-secondary btn--xs" onClick={() => incAction(inc, 'resolve')}>Resolve</button>
      )}
      {perms.canComment && (
        <button type="button" className="btn btn-secondary btn--xs" onClick={() => incAction(inc, 'comment')}>Comment</button>
      )}
    </>
  );

  return (
    <div className="alerts-container page-stack" data-qt-page-pending="false">
      <div className="al-view-bar">
        <nav className="al-view-switch" aria-label="Alerts workspace">
          <button type="button" className={`al-view-switch__btn ${view === 'alerts' ? 'is-active' : ''}`} onClick={() => onViewChange?.('alerts')}>
            <span className="al-view-switch__label">Active alerts</span>
            <span className={`al-view-switch__n${stats.active ? '' : ' is-zero'}`}>{stats.active}</span>
          </button>
          <button type="button" className={`al-view-switch__btn ${view === 'incidents' ? 'is-active' : ''}`} onClick={() => onViewChange?.('incidents')}>
            <span className="al-view-switch__label">Open incidents</span>
            <span className={`al-view-switch__n${openIncidents.length ? '' : ' is-zero'}`}>{openIncidents.length}</span>
          </button>
        </nav>
        {openCritInc > 0 && view === 'incidents' ? (
          <p className="al-view-meta" role="status">{openCritInc} critical incident{openCritInc === 1 ? '' : 's'}</p>
        ) : null}
      </div>

      <section className="al-kpi-row al-kpi-row--glass" aria-label="Operational summary" data-tour="page-alert-kpis">
        <button type="button" className="al-kpi al-kpi--glass" onClick={() => { onViewChange?.('alerts'); applyStatusF('ACTIVE'); applySevF('ALL'); }}>
          <span className="al-kpi__label">Active alerts</span>
          <span className="al-kpi__value"><AnimatedNumber value={activeCount} /></span>
          <span className="al-kpi__hint">Across {Object.keys(alertSummary?.by_backend || {}).length || stats.byBackend.length} backend{(Object.keys(alertSummary?.by_backend || {}).length || stats.byBackend.length) === 1 ? '' : 's'}</span>
        </button>
        <button
          type="button"
          className={`al-kpi al-kpi--glass${criticalCount === 0 ? ' is-locked' : ''}`}
          disabled={criticalCount === 0}
          title={criticalCount === 0 ? 'No critical active alerts' : 'Filter to critical active alerts'}
          onClick={() => { onViewChange?.('alerts'); applySevF('CRITICAL'); applyStatusF('ACTIVE'); }}
        >
          <span className="al-kpi__label">Critical (active)</span>
          <span className="al-kpi__value al-kpi__value--crit"><AnimatedNumber value={criticalCount} /></span>
          <span className="al-kpi__hint">{criticalCount === 0 ? 'None right now' : 'Needs immediate triage'}</span>
        </button>
        <button type="button" className="al-kpi al-kpi--glass" onClick={() => onViewChange?.('incidents')}>
          <span className="al-kpi__label">Open incidents</span>
          <span className="al-kpi__value"><AnimatedNumber value={openIncidents.length} /></span>
          <span className="al-kpi__hint">{openCritInc} critical · {openIncidents.length - openCritInc} other</span>
        </button>
        <button
          type="button"
          className={`al-kpi al-kpi--glass${unassignedInc === 0 ? ' is-locked' : ''}`}
          disabled={unassignedInc === 0}
          title={unassignedInc === 0 ? 'All open incidents have an owner' : 'Show unassigned incidents'}
          onClick={() => onViewChange?.('incidents')}
        >
          <span className="al-kpi__label">Unassigned incidents</span>
          <span className="al-kpi__value"><AnimatedNumber value={unassignedInc} /></span>
          <span className="al-kpi__hint">{unassignedInc === 0 ? 'All assigned' : 'Needs an owner'}</span>
        </button>
      </section>

      {view === 'alerts' && alertListScopeBanner ? (
        <ScopeBanner
          variant="info"
          items={[
            `Fleet DB: ${alertListScopeBanner.activeDb} active · ${alertListScopeBanner.stored ?? '—'} stored.`,
            `Table loads newest ${alertListScopeBanner.limit} alerts (${alertListScopeBanner.loaded} in memory${hasMoreAlerts ? '; use Load older' : ''}).`,
            'KPI counts above are fleet-wide from summary — filters apply only to the loaded slice.',
          ]}
        />
      ) : null}

      <CollapsibleSection
        id="al-cal-section"
        title={calTitle}
        help="Grouped by day — open a day to inspect alerts and incidents."
        className="card al-cal-embed al-card al-cal-compact"
        defaultOpen={false}
      >
        <div className="al-pad al-cal-compact__body">
          <OpsMonthCalendar
            layout="stacked"
            variant="default"
            dayDetailMode="modal"
            title={calTitle}
            showTitle={false}
            events={calEvents}
            onOpenEvent={(ev) => {
              if (typeof ev?.open === 'function') ev.open();
              else if (ev?.kind === 'Incident') openIncident(ev.id);
              else openAlert(ev.id);
            }}
            canAckAlerts={perms.canAckAlerts}
            canResolveAlerts={perms.canResolveAlerts}
            onAckAlert={(ev) => {
              const a = alertById.get(ev.id);
              if (a) bulk('acknowledge', [a]);
            }}
            onResolveAlert={(ev) => {
              const a = alertById.get(ev.id);
              if (a) bulk('resolve', [a]);
            }}
          />
        </div>
      </CollapsibleSection>

      {view === 'incidents' ? (
        <IncidentsPanel
          alerts={alerts}
          filteredIncidents={filteredIncidents}
          incActions={incActions}
          incCur={incCur}
          incLayout={incLayout}
          incPages={incPages}
          incQuery={incQuery}
          incRows={incRows}
          incidents={incidents}
          openBackend={openBackend}
          openIncident={openIncident}
          setIncLayout={setIncLayout}
          setIncPage={setIncPage}
          setIncQuery={setIncQuery}
          stopRow={stopRow}
          toggleBackendFilter={toggleBackendFilter}
        />
      ) : (
        <>
          <AlertListPanel
            CHILD_PAGE={CHILD_PAGE}
            alerts={alerts}
            applySevF={applySevF}
            applyStatusF={applyStatusF}
            backends={backends}
            bulk={bulk}
            childPage={childPage}
            clearFilters={clearFilters}
            curPage={curPage}
            expanded={expanded}
            filtersActive={filtersActive}
            grouped={grouped}
            hasMoreAlerts={hasMoreAlerts}
            listCountLabel={listCountLabel}
            listLayout={listLayout}
            loadMoreAlerts={loadMoreAlerts}
            loadingMore={loadingMore}
            openAlert={openAlert}
            openBackend={openBackend}
            pageRows={pageRows}
            pages={pages}
            perms={perms}
            query={query}
            rowActions={rowActions}
            rows={rows}
            scopeBackend={scopeBackend}
            setBackend={setBackend}
            setChildPage={setChildPage}
            setGrouped={setGrouped}
            setListLayout={setListLayout}
            setPage={setPage}
            setQuery={setQuery}
            setSort={setSort}
            sevF={sevF}
            sort={sort}
            sortTh={sortTh}
            statusF={statusF}
            stopRow={stopRow}
            toggleBackendFilter={toggleBackendFilter}
            toggleExpand={toggleExpand}
          />

          <CollapsibleSection id="al-chart-h" title="Alert detections · last 24 hours" help="New alerts created per hour (IST), stacked by severity. Not the same as how many are still ACTIVE." className="card al-card al-pad al-chart-card" defaultOpen>
            <p className="page-hint al-chart-hint">New detections per hour by severity — not the same as currently active count.</p>
            <QtECharts option={trendOption} style={{ height: 220, width: '100%' }} />
          </CollapsibleSection>

          <AlertSummaryPanel
            applySevF={applySevF}
            applyStatusF={applyStatusF}
            scopeBackend={scopeBackend}
            setBackend={setBackend}
            sevF={sevF}
            sevTotal={sevTotal}
            stats={stats}
            statusF={statusF}
          />


        </>
      )}

      <AlertDrawer
        drawerId={drawerId}
        alert={drawerAlert}
        alertDetail={alertDetail}
        relatedIncident={relatedIncident}
        perms={perms}
        onClose={closeDrawer}
        onOpenAlertWorkspace={onOpenAlertWorkspace}
        onOpenIncident={openIncident}
        onOpenBackend={openBackend}
        onDiscuss={() => setAlertDiscOpen(true)}
        bulk={bulk}
        nav={nav}
      />

      <IncidentDrawer
        incident={openInc}
        open={!!incDrawerId}
        onClose={() => setIncDrawerId(null)}
        onOpenIncident={onOpenIncident}
        onViewAlerts={(id) => { setIncDrawerId(null); setBackend(id); onViewChange?.('alerts'); }}
        onDiscuss={() => setIncDiscOpen(true)}
        nav={nav}
      />

      <DiscussionModal
        open={alertDiscOpen && !!drawerAlert}
        onClose={() => setAlertDiscOpen(false)}
        title={`Discussion (${(alertDetail?.comments || []).length})`}
        comments={alertDetail?.comments || []}
        canComment={perms.canComment}
        actorName={actorName}
        role={currentUser?.role}
        busy={alertCommentBusy}
        onPost={async (text) => {
          if (!drawerAlert) return;
          setAlertCommentBusy(true);
          try {
            await api.addAlertComment(drawerAlert.alert_id, text);
            const d = await api.getAlert(drawerAlert.alert_id);
            setAlertDetail(d);
            notifySuccess('Comment posted.');
          } catch (err) {
            notifyError(err?.message || String(err));
          } finally {
            setAlertCommentBusy(false);
          }
        }}
      />
      <DiscussionModal
        open={incDiscOpen && !!incDrawerId}
        onClose={() => setIncDiscOpen(false)}
        title={`Discussion (${(incidents.find((i) => i.incident_id === incDrawerId)?.comments || []).length})`}
        comments={incidents.find((i) => i.incident_id === incDrawerId)?.comments || []}
        canComment={perms.canComment}
        actorName={actorName}
        role={currentUser?.role}
        busy={incCommentBusy}
        onPost={async (text) => {
          if (!incDrawerId) return;
          setIncCommentBusy(true);
          try {
            await api.addIncidentComment(incDrawerId, text);
            notifySuccess('Comment added.');
            await load();
          } catch (err) {
            notifyError(err?.message || String(err));
          } finally {
            setIncCommentBusy(false);
          }
        }}
      />

      {dlg && <ConfirmDialog dlg={dlg} busy={busy} onCancel={() => setDlg(null)} onConfirm={dlg.onConfirm} />}
    </div>
  );
};
