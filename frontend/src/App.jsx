import React, { Suspense, useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { LayoutDashboard, Cpu, Activity, CheckCircle2, FileText, AlertTriangle, PlaySquare, Sun, Moon, Server, GitCompare, Menu, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { buildAppPath, parseAppPath, isLegacyAppPath } from './appNav.js';
import { EXECUTION_NAV, RESOURCES_NAV } from './appSidebarNav.js';
import { ALERTS_HUB_NAV, LABS_TELEMETRY_NAV } from './appPrimaryNav.js';
import { buildDriftInvestigationLocation } from './lib/investigationLinks.js';

import { IstClock } from './components/shell/IstClock.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { OnboardingFlow } from './appLazyPages.js';
import { BoneyardSkeleton } from './components/ui/Skeleton';
import { api } from './services/api';
import { warmConsoleCache, resetConsoleWarmCache } from './lib/warmConsoleCache.js';
import { filmWarmEnabled, warmFilmJourney } from './lib/qtFilmWarm.js';
import { invalidateApiGetCache } from './services/api';
import { useTheme } from './components/ui/ThemeProvider';
import { PageHeader } from './components/observability/PageHeader.jsx';
import { resolvePageContext } from './utils/pageContext.js';
import { PageActionsProvider, usePageActions } from './context/PageActionsContext.jsx';
import { AlertsSummaryProvider, useAlertsSummary } from './context/AlertsSummaryContext.jsx';
import { A11yPreheader } from './components/shell/A11yPreheader.jsx';
import { ProductTour } from './components/onboarding/ProductTour.jsx';
import { ConfirmDialog } from './components/observability/ConfirmDialog.jsx';
import { QtQuickActionDock } from './components/quick-actions/QtQuickActionDock.jsx';
import { OperatorNoticeBell } from './components/shell/OperatorNoticeBell.jsx';
import { DENSITY_EVENT, DENSITY_KEY, readDensity, writeDensity } from './utils/uiPreferences.js';
import { OnScreenKeyboard } from './components/shell/OnScreenKeyboard.jsx';
import { filterConsoleTourSteps } from './lib/consoleTour.js';
import { consumeConsoleTourPending, shouldRunOnboarding } from './lib/onboardingState.js';
import { canManageFleet, canSeeNavItem } from './lib/permissions.js';
import { clearSession } from './lib/sessionAuth.js';
import { saveReturnPath, useSessionGuard } from './hooks/useSessionGuard.js';
import { CommandPalette, useCommandPaletteShortcut } from './components/shell/CommandPalette.jsx';
import { COPY } from './copy/operator.js';
import { ConsoleErrorBoundary } from './components/shell/RouteStatus.jsx';
import { QtFilmReadyWatcher } from './components/shell/QtFilmReadyWatcher.jsx';
import { landingPathForRole } from './lib/permissions.js';
import { cacheWorkspacePrefs, readCachedAlertsView, readCachedLandingPath } from './lib/userLandingPrefs.js';
import { resolveDefaultBackendId, backendExists } from './lib/defaultBackend.js';
import { ConsoleContent } from './app/ConsoleContent.jsx';
import { ConsoleSidebar } from './app/ConsoleSidebar.jsx';

function skeletonFor(topic, backendSubTab) {
  if (topic === 'alerts') return 'alerts';
  if (topic === 'operations') return 'ops';
  if (topic === 'investigate') return 'timeline';
  if (topic === 'admin' || topic === 'settings') return 'settings';
  if (topic === 'backends' && backendSubTab === 'details') return 'backend';
  if (topic === 'backends' || topic === 'execution' || topic === 'reports') return 'table';
  if (topic === 'telemetry' || topic === 'resources' || topic === 'platform') return 'grid';
  return 'overview';
}

const SIDEBAR_COLLAPSE_KEY = 'qtelescope_sidebar_collapsed';

function AppShell({ currentUser, onLogout, onUserUpdate, sessionBooting = false }) {
  const { actions: pageActions } = usePageActions();
  const { resolved, setTheme } = useTheme();

  const [collapsed, setCollapsed] = useState(() => {
    try {
      const stored = localStorage.getItem(SIDEBAR_COLLAPSE_KEY);
      if (stored === null) return true;
      return stored === '1';
    } catch {
      return true;
    }
  });
  const [hoverExpand, setHoverExpand] = useState(false);
  const [density, setDensity] = useState(readDensity);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileShell, setMobileShell] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(max-width: 899px)').matches;
  });

  // Sidebar Head Topics
  const [mainTopic, setMainTopic] = useState('home');

  const { activeCount: activeAlertsCount, criticalCount: criticalAlertsCount } = useAlertsSummary();
  // Sub-view selectors for each Head Topic
  const [backendSubTab, setBackendSubTab] = useState('inventory');
  const [telemetrySubTab, setTelemetrySubTab] = useState('live');
  const [executionSubTab, setExecutionSubTab] = useState('jobs');
  const [resourceSubTab, setResourceSubTab] = useState('health');
  const [alertsView, setAlertsView] = useState(() => readCachedAlertsView());
  const [consoleHomePath, setConsoleHomePath] = useState('/app/overview');
  const [operationsSubTab, setOperationsSubTab] = useState('centre');
  const [investigateSubTab, setInvestigateSubTab] = useState('timeline');
  const [adminSubTab, setAdminSubTab] = useState('hub');
  const [backendWorkspaceTab, setBackendWorkspaceTab] = useState('overview');

  const [selectedBackendId, setSelectedBackendId] = useState('');
  const [selectedIncidentId, setSelectedIncidentId] = useState('');
  const [selectedAlertId, setSelectedAlertId] = useState('');

  const location = useLocation();
  const navigate = useNavigate();
  const [productTourOpen, setProductTourOpen] = useState(false);
  const [logoutDlg, setLogoutDlg] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  useCommandPaletteShortcut(() => setCommandOpen(true));
  const [expandedBranches, setExpandedBranches] = useState(() => new Set());
  const canConfigure = canManageFleet(currentUser);
  const tourSteps = useMemo(
    () => filterConsoleTourSteps(currentUser, canSeeNavItem),
    [currentUser],
  );

  const handleTourStep = useCallback((step) => {
    if (!step) return;
    if (step.branch) {
      setExpandedBranches((prev) => {
        if (prev.has(step.branch)) return prev;
        const next = new Set(prev);
        next.add(step.branch);
        return next;
      });
    }
    if (step.path && location.pathname !== step.path) {
      navigate(step.path);
    }
  }, [location.pathname, navigate]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('startTour') === '1') {
      setProductTourOpen(true);
      navigate({ pathname: location.pathname, search: '' }, { replace: true });
    }
  }, [location.search, location.pathname, navigate]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 899px)');
    const onMq = () => {
      setMobileShell(mq.matches);
      if (!mq.matches) setMobileNavOpen(false);
    };
    onMq();
    mq.addEventListener('change', onMq);
    return () => mq.removeEventListener('change', onMq);
  }, []);

  useEffect(() => {
    document.body.classList.toggle('shell-mobile-nav-open', mobileNavOpen);
    return () => document.body.classList.remove('shell-mobile-nav-open');
  }, [mobileNavOpen]);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const syncDensity = () => setDensity(readDensity());
    const onDensityEvent = (e) => {
      const mode = e?.detail?.mode;
      if (mode === 'compact' || mode === 'comfortable') setDensity(mode);
      else syncDensity();
    };
    const onStorage = (e) => {
      if (e.key === DENSITY_KEY) syncDensity();
    };
    window.addEventListener(DENSITY_EVENT, onDensityEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(DENSITY_EVENT, onDensityEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    if (consumeConsoleTourPending(currentUser?.username)) {
      setProductTourOpen(true);
    }
  }, [currentUser?.username]);

  useEffect(() => {
    if (!currentUser?.username) return undefined;
    let cancelled = false;
    const fallback = landingPathForRole(currentUser?.role) || '/app/overview';
    setConsoleHomePath(readCachedLandingPath(fallback));
    api.getUserPreferences()
      .then((p) => {
        if (cancelled) return;
        cacheWorkspacePrefs(p || {});
        setConsoleHomePath(readCachedLandingPath(fallback));
        const av = p?.default_alerts_view;
        if (av === 'incidents' || av === 'alerts') setAlertsView(av);
        if (p?.theme === 'light' || p?.theme === 'dark' || p?.theme === 'system') {
          setTheme(p.theme);
        }
        if (p?.display_density === 'compact' || p?.display_density === 'comfortable') {
          writeDensity(p.display_density);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [currentUser?.username, currentUser?.role, setTheme]);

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
    const pathParts = location.pathname.split('/').filter(Boolean);
    const bareAlertsRoute =
      parsed.mainTopic === 'alerts' && pathParts.length === 2 && pathParts[1] === 'alerts';
    setAlertsView(bareAlertsRoute ? readCachedAlertsView() : parsed.alertsView);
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
    const search = new URLSearchParams(location.search);
    if (patch.mainTopic && patch.mainTopic !== 'alerts') {
      search.delete('alert');
    }
    const onQueues = next.mainTopic === 'execution' && next.executionSubTab === 'queues';
    if (!onQueues) search.delete('queue');
    const q = search.toString();
    navigate({
      pathname: buildAppPath(next),
      search: q ? `?${q}` : '',
    });
  }, [navigate, location.search]);

  const onNavigateAlerts = useCallback(() => go({ mainTopic: 'alerts', alertsView: 'alerts' }), [go]);
  const onNavigateJobs = useCallback(() => go({ mainTopic: 'execution', executionSubTab: 'jobs' }), [go]);
  const onNavigateInventory = useCallback(() => go({ mainTopic: 'backends', backendSubTab: 'inventory' }), [go]);
  const onNavigateBackend = useCallback(
    (id) => go({ mainTopic: 'backends', backendSubTab: 'details', selectedBackendId: id }),
    [go],
  );
  const onNavigateOperations = useCallback(() => go({ mainTopic: 'operations', operationsSubTab: 'centre' }), [go]);
  const onNavigatePlatformHealth = useCallback(() => go({ mainTopic: 'platform' }), [go]);
  const onNavigateTimeline = useCallback(() => go({ mainTopic: 'investigate', investigateSubTab: 'timeline' }), [go]);
  const onNavigateCompare = useCallback(() => go({ mainTopic: 'telemetry', telemetrySubTab: 'compare' }), [go]);
  const onNavigateResourceHealth = useCallback(() => go({ mainTopic: 'resources', resourceSubTab: 'health' }), [go]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSE_KEY, collapsed ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [collapsed]);

  useEffect(() => {
    if (!collapsed && hoverExpand) setHoverExpand(false);
  }, [collapsed, hoverExpand]);

  useEffect(() => {
    if (['telemetry', 'execution', 'resources', 'alerts', 'admin'].includes(mainTopic)) {
      setExpandedBranches((prev) => new Set(prev).add(mainTopic));
    }
  }, [mainTopic]);

  const performLogout = async () => {
    setLogoutBusy(true);
    try {
      await api.logout();
    } catch {
      /* session may already be invalid */
    }
    clearSession();
    setLogoutDlg(false);
    onLogout?.();
    setLogoutBusy(false);
  };

  const tourSidebarOpen = productTourOpen;
  const effectiveCollapsed = collapsed && !hoverExpand && !tourSidebarOpen && !(mobileShell && mobileNavOpen);

  const handleSelectBackend = (id) => {
    go({
      mainTopic: 'backends',
      backendSubTab: 'details',
      selectedBackendId: id,
      backendWorkspaceTab: 'overview',
    });
  };

  const openAlertInvestigation = (alert) => {
    const backendId = alert?.backend_id || '';
    const search = new URLSearchParams();
    if (backendId) search.set('backend', backendId);
    if (alert?.alert_id) search.set('alert', alert.alert_id);
    const q = search.toString();
    navigate({
      pathname: '/app/investigate/timeline',
      search: q ? `?${q}` : '',
    });
  };

  const openAlertDrift = (alert) => {
    const backendId = alert?.backend_id || '';
    if (!backendId) return;
    navigate(buildDriftInvestigationLocation({ backendId }));
  };

  const openBackendWorkspace = (backendId, tab = 'overview') => {
    go({
      mainTopic: 'backends',
      backendSubTab: 'details',
      selectedBackendId: backendId,
      backendWorkspaceTab: tab,
    });
  };

  const pageContext = resolvePageContext({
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

  useEffect(() => {
    const unmatched = parseAppPath(location.pathname).unmatched;
    const label = unmatched ? COPY.shell.notFoundTitle : pageContext.title;
    document.title = label ? `${label} · Q-TeleScope` : 'Q-TeleScope';
  }, [location.pathname, pageContext.title]);

  const headerBreadcrumbs = useMemo(() => {
    if (mainTopic === 'alerts' && selectedAlertId) {
      return [
        ...pageContext.breadcrumbs.slice(0, -1),
        { label: 'Active alerts', onClick: () => go({ mainTopic: 'alerts', alertsView: 'alerts', selectedAlertId: '' }) },
        { label: selectedAlertId },
      ];
    }
    if (mainTopic === 'alerts' && selectedIncidentId) {
      return [
        ...pageContext.breadcrumbs.slice(0, -1),
        { label: 'Incidents', onClick: () => go({ mainTopic: 'alerts', alertsView: 'incidents', selectedIncidentId: '' }) },
        { label: selectedIncidentId },
      ];
    }
    if (mainTopic !== 'backends') return pageContext.breadcrumbs;
    return pageContext.breadcrumbs.map((crumb) => {
      if (crumb.label === 'Backend library') {
        return { ...crumb, onClick: onNavigateInventory };
      }
      return crumb;
    });
  }, [mainTopic, pageContext.breadcrumbs, onNavigateInventory, selectedIncidentId, selectedAlertId, go]);

  const shellNavState = {
    mainTopic,
    telemetrySubTab,
    executionSubTab,
    resourceSubTab,
    alertsView,
    adminSubTab,
    selectedAlertId,
    selectedIncidentId,
  };

  const navGroups = useMemo(() => {
    const items = [
      { id: 'home', label: 'Overview', icon: LayoutDashboard },
      { id: 'backends', label: 'Backends', icon: Cpu },
      { id: 'compare', label: 'Compare & routing', icon: GitCompare },
      { id: 'telemetry', label: 'Telemetry', icon: Activity, children: LABS_TELEMETRY_NAV },
      { id: 'execution', label: 'Execution', icon: PlaySquare, children: EXECUTION_NAV },
      { id: 'resources', label: 'Resources', icon: CheckCircle2, children: RESOURCES_NAV },
      { id: 'platform', label: 'Platform health', icon: Server },
      {
        id: 'alerts',
        label: 'Alerts',
        icon: AlertTriangle,
        children: ALERTS_HUB_NAV,
        badge: criticalAlertsCount > 0 ? criticalAlertsCount : (activeAlertsCount > 0 ? activeAlertsCount : 0),
        badgeVariant: criticalAlertsCount > 0 ? 'critical' : 'total',
        badgeTitle: criticalAlertsCount > 0
          ? `${criticalAlertsCount} critical · ${activeAlertsCount} active`
          : `${activeAlertsCount} active alerts`,
      },
      { id: 'reports', label: 'Reports', icon: FileText },
    ].filter((item) => canSeeNavItem(currentUser, item.id));
    return items.length ? [{ items }] : [];
  }, [activeAlertsCount, criticalAlertsCount, currentUser]);

  const displayName = currentUser.full_name || currentUser.username;

  return (
    <>
    <QtFilmReadyWatcher />
    <div className="app-shell">
      <A11yPreheader />
    <div className="app-container">
      {mobileNavOpen ? (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
        />
      ) : null}
      <ConsoleSidebar currentUser={currentUser} collapsed={collapsed} setCollapsed={setCollapsed} hoverExpand={hoverExpand} setHoverExpand={setHoverExpand} mobileNavOpen={mobileNavOpen} setMobileNavOpen={setMobileNavOpen} mobileShell={mobileShell} mainTopic={mainTopic} telemetrySubTab={telemetrySubTab} consoleHomePath={consoleHomePath} setLogoutDlg={setLogoutDlg} expandedBranches={expandedBranches} setExpandedBranches={setExpandedBranches} go={go} tourSidebarOpen={tourSidebarOpen} effectiveCollapsed={effectiveCollapsed} shellNavState={shellNavState} navGroups={navGroups} displayName={displayName} />

      <main
        id="main-content"
        tabIndex={-1}
        className={`main-content${collapsed ? ' main-content--collapsed' : ''}${hoverExpand && collapsed ? ' main-content--hover-expanded' : ''}`}
      >
        <header className="app-page-head">
          {mobileShell ? (
            <button
              type="button"
              className="btn btn-secondary btn-icon-only app-page-head__menu qt-pressable"
              aria-expanded={mobileNavOpen}
              aria-controls="console-sidebar-nav"
              aria-label={mobileNavOpen ? 'Close menu' : 'Open menu'}
              onClick={() => setMobileNavOpen((open) => !open)}
            >
              {mobileNavOpen ? <X size={18} aria-hidden /> : <Menu size={18} aria-hidden />}
            </button>
          ) : null}
          <PageHeader
            embedded
            breadcrumbs={headerBreadcrumbs}
            title={parseAppPath(location.pathname).unmatched ? COPY.shell.notFoundTitle : pageContext.title}
            description={pageContext.description}
            backendId={pageContext.backendId}
            actions={pageActions}
            trailing={(
              <div className="app-page-head__global">
                <OperatorNoticeBell />
                <IstClock compact />
                <button
                  type="button"
                  className="btn btn-secondary qt-pressable"
                  onClick={() => setTheme(resolved === 'dark' ? 'light' : 'dark')}
                  title={resolved === 'dark' ? 'Switch to light' : 'Switch to dark'}
                  aria-label="Toggle theme"
                >
                  {resolved === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                </button>
              </div>
            )}
          />
        </header>

        <div id="page-content" tabIndex={-1} className={`page-container page-container--${density}`}>
          {sessionBooting ? (
            <BoneyardSkeleton layout={skeletonFor(mainTopic, backendSubTab)} />
          ) : (
            <ConsoleErrorBoundary resetKey={location.pathname}>
              <Suspense fallback={<BoneyardSkeleton layout={skeletonFor(mainTopic, backendSubTab)} />}>
                <div className="page-enter" data-route={location.pathname}>
                  <ConsoleContent currentUser={currentUser} onUserUpdate={onUserUpdate} mainTopic={mainTopic} backendSubTab={backendSubTab} telemetrySubTab={telemetrySubTab} executionSubTab={executionSubTab} resourceSubTab={resourceSubTab} alertsView={alertsView} adminSubTab={adminSubTab} backendWorkspaceTab={backendWorkspaceTab} selectedBackendId={selectedBackendId} selectedIncidentId={selectedIncidentId} selectedAlertId={selectedAlertId} location={location} canConfigure={canConfigure} go={go} onNavigateAlerts={onNavigateAlerts} onNavigateJobs={onNavigateJobs} onNavigateInventory={onNavigateInventory} onNavigateBackend={onNavigateBackend} onNavigateOperations={onNavigateOperations} onNavigatePlatformHealth={onNavigatePlatformHealth} onNavigateTimeline={onNavigateTimeline} onNavigateCompare={onNavigateCompare} onNavigateResourceHealth={onNavigateResourceHealth} handleSelectBackend={handleSelectBackend} openAlertInvestigation={openAlertInvestigation} openAlertDrift={openAlertDrift} openBackendWorkspace={openBackendWorkspace} />
                </div>
              </Suspense>
            </ConsoleErrorBoundary>
          )}
        </div>
      </main>
    </div>
    </div>
    <OnScreenKeyboard />
    <ProductTour
      open={productTourOpen}
      steps={tourSteps}
      onStep={handleTourStep}
      onClose={() => setProductTourOpen(false)}
    />
    <QtQuickActionDock
      currentUser={currentUser}
      onStartTour={() => setProductTourOpen(true)}
      activeAlertsCount={activeAlertsCount}
      criticalAlertsCount={criticalAlertsCount}
    />
    <CommandPalette
      open={commandOpen}
      onClose={() => setCommandOpen(false)}
      currentUser={currentUser}
      onStartTour={() => setProductTourOpen(true)}
    />
    {logoutDlg && (
      <ConfirmDialog
        danger
        busy={logoutBusy}
        dlg={{
          title: 'Sign out?',
          body: 'Your session on this device will end. Unsaved work in open forms may be lost.',
          confirm: 'Yes, sign out',
        }}
        onCancel={() => !logoutBusy && setLogoutDlg(false)}
        onConfirm={performLogout}
      />
    )}
    </>
  );
}

export const App = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('quantum_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const handleLoginSuccess = (userObj) => {
    setCurrentUser(userObj);
  };

  const endSession = useCallback(() => {
    resetConsoleWarmCache();
    invalidateApiGetCache('');
    setCurrentUser(null);
  }, []);
  const refreshSession = useCallback((user) => setCurrentUser(user), []);
  // Gate overview until /auth/me confirms the Bearer token (avoids 401 race after API restart).
  const [sessionChecked, setSessionChecked] = useState(() => !currentUser?.token);
  const markSessionReady = useCallback(() => setSessionChecked(true), []);

  useEffect(() => {
    setSessionChecked(!currentUser?.token);
  }, [currentUser?.token]);

  // Opened a deep link while signed out: come back to it after sign-in. Mount only, so sign-out does not set it.
  useEffect(() => {
    if (!currentUser) saveReturnPath(location.pathname, location.search);
  }, []);

  useSessionGuard(currentUser, {
    onEnd: endSession,
    onRefresh: refreshSession,
    onReady: markSessionReady,
  });

  useEffect(() => {
    if (!currentUser?.token || !sessionChecked) return;
    warmConsoleCache();
    if (filmWarmEnabled()) warmFilmJourney().catch(() => {});
  }, [currentUser?.token, sessionChecked]);

  useEffect(() => {
    if (!currentUser || !sessionChecked) return;
    if (
      shouldRunOnboarding(currentUser)
      && !location.pathname.startsWith('/app/onboarding')
    ) {
      navigate('/app/onboarding', { replace: true });
    }
  }, [currentUser, sessionChecked, location.pathname, navigate]);

  if (!currentUser) {
    return (
      <LoginPage onLoginSuccess={handleLoginSuccess} />
    );
  }

  if (location.pathname.startsWith('/app/onboarding')) {
    return (
      <OnboardingFlow currentUser={currentUser} />
    );
  }

  return (
    <AlertsSummaryProvider enabled={sessionChecked}>
      <PageActionsProvider>
        <AppShell
          currentUser={currentUser}
          onLogout={endSession}
          onUserUpdate={setCurrentUser}
          sessionBooting={!sessionChecked}
        />
      </PageActionsProvider>
    </AlertsSummaryProvider>
  );
};

export default App;
