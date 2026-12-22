import { useCallback, useEffect, useRef, useState } from 'react';
import { buildAppPath, parseAppPath, isLegacyAppPath } from '../appNav.js';
import { api } from '../services/api';
import { readCachedAlertsView } from '../lib/userLandingPrefs.js';
import { resolveDefaultBackendId, backendExists } from '../lib/defaultBackend.js';
import { mergeScopeSearch } from '../lib/appScopeQuery.js';

/** Console navigation state derived from the URL, plus the `go(patch)` navigator. */
export function useConsoleNav(location, navigate) {
  const [mainTopic, setMainTopic] = useState('home');
  const [backendSubTab, setBackendSubTab] = useState('inventory');
  const [telemetrySubTab, setTelemetrySubTab] = useState('live');
  const [executionSubTab, setExecutionSubTab] = useState('jobs');
  const [resourceSubTab, setResourceSubTab] = useState('health');
  const [savedAlertsView, setSavedAlertsView] = useState(() => readCachedAlertsView());
  const [operationsSubTab, setOperationsSubTab] = useState('centre');
  const [investigateSubTab, setInvestigateSubTab] = useState('timeline');
  const [adminSubTab, setAdminSubTab] = useState('hub');
  const [backendWorkspaceTab, setBackendWorkspaceTab] = useState('overview');

  const [selectedBackendId, setSelectedBackendId] = useState('');
  const [selectedIncidentId, setSelectedIncidentId] = useState('');
  const [selectedAlertId, setSelectedAlertId] = useState('');

  const search = new URLSearchParams(location.search);
  const useSavedAlertView = /^\/app\/alerts\/?$/.test(location.pathname)
    && !['view', 'alert', 'severity', 'status'].some((key) => search.has(key));
  const alertsView = useSavedAlertView ? savedAlertsView : parseAppPath(location.pathname).alertsView;

  const navStateRef = useRef({
    mainTopic,
    backendSubTab,
    telemetrySubTab,
    executionSubTab,
    resourceSubTab,
    alertsView,
    operationsSubTab,
    investigateSubTab,
    adminSubTab,
    backendWorkspaceTab,
    selectedBackendId,
    selectedIncidentId,
    selectedAlertId,
  });
  navStateRef.current = {
    mainTopic,
    backendSubTab,
    telemetrySubTab,
    executionSubTab,
    resourceSubTab,
    alertsView,
    operationsSubTab,
    investigateSubTab,
    adminSubTab,
    backendWorkspaceTab,
    selectedBackendId,
    selectedIncidentId,
    selectedAlertId,
  };

  useEffect(() => {
    let cancelled = false;
    api.getBackends()
      .then((list) => {
        if (cancelled) return;
        const fromPath = parseAppPath(location.pathname).selectedBackendId;
        setSelectedBackendId((cur) => {
          const pick = fromPath || cur;
          if (pick && backendExists(list, pick)) return pick;
          if (cur && backendExists(list, cur)) return cur;
          return resolveDefaultBackendId(list, fromPath || cur);
        });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- fleet default once on shell mount

  useEffect(() => {
    const parsed = parseAppPath(location.pathname);
    setMainTopic(parsed.mainTopic);
    setBackendSubTab(parsed.backendSubTab);
    setTelemetrySubTab(parsed.telemetrySubTab);
    setExecutionSubTab(parsed.executionSubTab);
    setResourceSubTab(parsed.resourceSubTab);
    setOperationsSubTab(parsed.operationsSubTab);
    setInvestigateSubTab(parsed.investigateSubTab);
    setAdminSubTab(parsed.adminSubTab);
    setBackendWorkspaceTab(parsed.backendWorkspaceTab);
    if (parsed.selectedBackendId != null) setSelectedBackendId(parsed.selectedBackendId);
    setSelectedIncidentId(parsed.selectedIncidentId || '');
    setSelectedAlertId(parsed.selectedAlertId || '');
  }, [location.pathname]);

  /** Legacy aliases only — do not rewrite URL on every nav state tick (caused redirect flicker). */
  useEffect(() => {
    if (!isLegacyAppPath(location.pathname)) return;
    const canonical = buildAppPath(parseAppPath(location.pathname));
    if (location.pathname !== canonical) {
      navigate({ pathname: canonical, search: location.search }, { replace: true });
    }
  }, [location.pathname, location.search, navigate]);

  const go = useCallback((patch) => {
    const next = { ...navStateRef.current, ...patch };
    const search = mergeScopeSearch(location.search, patch.alertFilters || {});
    if (next.mainTopic !== 'alerts' || patch.selectedAlertId === '' || patch.alertFilters || patch.alertsView === 'incidents') {
      search.delete('alert');
    }
    if (next.mainTopic !== 'alerts' || next.alertsView === 'incidents') search.delete('view');
    else if (patch.alertsView === 'alerts') search.set('view', 'alerts');
    const onQueues = next.mainTopic === 'execution' && next.executionSubTab === 'queues';
    if (!onQueues) search.delete('queue');
    const q = search.toString();
    navigate({
      pathname: buildAppPath(next),
      search: q ? `?${q}` : '',
    });
  }, [navigate, location.search]);


  return {
    mainTopic, backendSubTab, telemetrySubTab, executionSubTab, resourceSubTab, alertsView,
    operationsSubTab, investigateSubTab, adminSubTab, backendWorkspaceTab,
    selectedBackendId, selectedIncidentId, selectedAlertId,
    setSavedAlertsView, setSelectedBackendId, go,
  };
}
