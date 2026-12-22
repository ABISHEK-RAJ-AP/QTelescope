import React from 'react';
import { parseAppPath } from '../appNav.js';
import { DashboardHome, BackendInventory, BackendDetails, LiveTelemetry, CalibrationStatus, DriftAnalysis, HistoricalTrends, MetricsExplorer, TopologyExplorer, CalibrationTimeline, MetricsCoverage, BackendComparison, AnomalyMonitor, TemporalReplay, JobMonitoring, QueueMonitoring, ResourceHealth, PlacementAdvisor, EnvironmentPage, DeviceCapabilities, AlertsEvents, ReportsPage, AdministrationPage, OperationsCentre, PlatformHealth, OpsTimeline, UserSettings, IncidentDetailPage, AlertDetailPage, DesignSystemGallery, GovernanceWorkspace, Benchmarks } from '../appLazyPages.js';
import { reservationsOn } from '../lib/previewFlags.js';
import { canSeeNavItem, canViewAuditLog, visibleAdminNav } from '../lib/permissions.js';
import { AccessDenied, NotFoundPage } from '../components/shell/RouteStatus.jsx';
import { AlertWorkspaceNav } from '../pages/alerts/AlertWorkspaceNav.jsx';

function alertsWorkspace(view, content) {
  return (
    <div className="page-stack">
      <div className="al-view-bar"><AlertWorkspaceNav view={view} /></div>
      {content}
    </div>
  );
}

export function ConsoleContent({ currentUser, onUserUpdate, mainTopic, backendSubTab, telemetrySubTab, executionSubTab, resourceSubTab, alertsView, adminSubTab, backendWorkspaceTab, selectedBackendId, selectedIncidentId, selectedAlertId, location, canConfigure, go, onNavigateAlerts, onNavigateJobs, onNavigateInventory, onNavigateBackend, onNavigateOperations, onNavigatePlatformHealth, onNavigateTimeline, onNavigateCompare, onNavigateResourceHealth, handleSelectBackend, openAlertInvestigation, openAlertDrift, openBackendWorkspace }) {
    if (parseAppPath(location.pathname).unmatched) {
      return <NotFoundPage variant="console" />;
    }
    if (mainTopic !== 'settings' && mainTopic !== 'onboarding' && mainTopic !== 'design' && !canSeeNavItem(currentUser, mainTopic)) {
      return <AccessDenied role={currentUser?.role_label || currentUser?.role} />;
    }
    switch (mainTopic) {
      case 'design':
        // internal style guide: not a product page
        return import.meta.env.DEV ? <DesignSystemGallery /> : <NotFoundPage variant="console" />;

      case 'home':
        return (
          <DashboardHome
            onNavigateAlerts={onNavigateAlerts}
            onNavigateJobs={onNavigateJobs}
            onNavigateInventory={onNavigateInventory}
            onNavigateBackend={onNavigateBackend}
            onNavigateOperations={onNavigateOperations}
            onNavigatePlatformHealth={onNavigatePlatformHealth}
            onNavigateTimeline={onNavigateTimeline}
            onNavigateCompare={onNavigateCompare}
            onNavigateResourceHealth={onNavigateResourceHealth}
          />
        );

      case 'operations':
        return (
          <OperationsCentre
            onOpenIncidents={() => go({ mainTopic: 'alerts', alertsView: 'incidents' })}
            onOpenAlerts={() => go({ mainTopic: 'alerts', alertsView: 'alerts' })}
            onOpenFleetInventory={() => go({ mainTopic: 'backends', backendSubTab: 'inventory' })}
            onInvestigateAlert={openAlertInvestigation}
          />
        );

      case 'benchmarks':
        return <Benchmarks />;
      case 'platform':
        return <PlatformHealth />;

      case 'investigate':
        return <OpsTimeline />;

      case 'backends':
        if (backendSubTab === 'details') {
          return (
            <BackendDetails
              backendId={selectedBackendId}
              workspaceTab={backendWorkspaceTab}
              onWorkspaceTabChange={(tab) => go({
                mainTopic: 'backends',
                backendSubTab: 'details',
                selectedBackendId,
                backendWorkspaceTab: tab,
              })}
              onBack={() => go({ mainTopic: 'backends', backendSubTab: 'inventory' })}
            />
          );
        }
        return (
          <BackendInventory
            onSelectBackend={handleSelectBackend}
            isAdmin={canConfigure}
          />
        );

      case 'telemetry':
        return (
          <>
            {telemetrySubTab === 'live' && <LiveTelemetry />}
            {telemetrySubTab === 'calibration' && <CalibrationStatus />}
            {telemetrySubTab === 'drift' && <DriftAnalysis />}
            {telemetrySubTab === 'trends' && <HistoricalTrends />}
            {telemetrySubTab === 'explorer' && <MetricsExplorer />}
            {telemetrySubTab === 'topology' && <TopologyExplorer />}
            {telemetrySubTab === 'cal-timeline' && <CalibrationTimeline />}
            {telemetrySubTab === 'compare' && <BackendComparison />}
            {telemetrySubTab === 'anomalies' && <AnomalyMonitor />}
            {telemetrySubTab === 'replay' && <TemporalReplay />}
            {telemetrySubTab === 'metrics' && <MetricsCoverage />}
          </>
        );

      case 'alerts':
        if (selectedAlertId) {
          return alertsWorkspace('alerts', (
            <AlertDetailPage
              alertId={selectedAlertId}
              currentUser={currentUser}
              onBack={() => go({ mainTopic: 'alerts', alertsView: 'alerts', selectedAlertId: '' })}
              onOpenIncident={(id) => go({
                mainTopic: 'alerts',
                alertsView: 'incidents',
                selectedIncidentId: id,
                selectedAlertId: '',
              })}
              onInvestigateTimeline={openAlertInvestigation}
              onInvestigateDrift={openAlertDrift}
              onOpenBackend={(backendId) => openBackendWorkspace(backendId, 'qubits')}
            />
          ));
        }
        if (selectedIncidentId) {
          return alertsWorkspace('incidents', (
            <IncidentDetailPage
              incidentId={selectedIncidentId}
              currentUser={currentUser}
              onBack={() => go({ mainTopic: 'alerts', alertsView: 'incidents', selectedIncidentId: '' })}
              onOpenAlert={(id) => go({
                mainTopic: 'alerts',
                alertsView: 'alerts',
                selectedAlertId: id,
                selectedIncidentId: '',
              })}
            />
          ));
        }
        return alertsWorkspace(alertsView, (
          <AlertsEvents
            view={alertsView}
            currentUser={currentUser}
            onOpenAlertWorkspace={(id) => go({ mainTopic: 'alerts', alertsView: 'alerts', selectedAlertId: id })}
            onOpenIncident={(id) => go({ mainTopic: 'alerts', alertsView: 'incidents', selectedIncidentId: id })}
            onViewChange={(view, alertFilters) => go({
              mainTopic: 'alerts',
              alertsView: view,
              alertFilters,
              selectedIncidentId: '',
              selectedAlertId: '',
            })}
            onInvestigateTimeline={openAlertInvestigation}
            onInvestigateDrift={openAlertDrift}
            onOpenBackend={(backendId) => openBackendWorkspace(backendId, 'qubits')}
          />
        ));

      case 'settings':
        return (
          <UserSettings
            currentUser={currentUser}
            onUserUpdate={(next) => {
              try {
                localStorage.setItem('quantum_user', JSON.stringify(next));
              } catch { /* ignore */ }
              onUserUpdate?.(next);
            }}
          />
        );

      case 'execution':
        return executionSubTab === 'queues' ? (
          <QueueMonitoring onSelectBackend={(id) => openBackendWorkspace(id, 'execution')} />
        ) : (
          <JobMonitoring onOpenBackendWorkspace={(id) => openBackendWorkspace(id, 'execution')} />
        );

      case 'resources':
        if (resourceSubTab === 'placement') return <PlacementAdvisor />;
        if (resourceSubTab === 'environment') return <EnvironmentPage />;
        if (resourceSubTab === 'capabilities' || resourceSubTab === 'qdmi') return <DeviceCapabilities />;
        return <ResourceHealth />;

      case 'reservations':
        return reservationsOn() ? <GovernanceWorkspace /> : <NotFoundPage />;

      case 'reports':
        return <ReportsPage />;

      case 'admin': {
        if (adminSubTab === 'logs') {
          return canViewAuditLog(currentUser)
            ? <AdministrationPage section="logs" />
            : <AccessDenied role={currentUser?.role_label || currentUser?.role} />;
        }
        const adminChildren = visibleAdminNav(currentUser);
        if (!adminChildren.length || !adminChildren.some((c) => c.value === adminSubTab || adminSubTab === 'hub')) {
          return <AccessDenied role={currentUser?.role_label || currentUser?.role} />;
        }
        const section = adminChildren.some((c) => c.value === adminSubTab) ? adminSubTab : adminChildren[0].value;
        return (
          <AdministrationPage
            section={section}
          />
        );
      }

      default:
        return (
          <DashboardHome
            onNavigateAlerts={onNavigateAlerts}
            onNavigateJobs={onNavigateJobs}
            onNavigateInventory={onNavigateInventory}
            onNavigateBackend={onNavigateBackend}
            onNavigateOperations={onNavigateOperations}
            onNavigatePlatformHealth={onNavigatePlatformHealth}
            onNavigateTimeline={onNavigateTimeline}
            onNavigateCompare={onNavigateCompare}
            onNavigateResourceHealth={onNavigateResourceHealth}
          />
        );
    }
}
