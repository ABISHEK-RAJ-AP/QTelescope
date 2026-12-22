import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { BoneyardSkeleton } from '../components/ui/Skeleton';
import { RefreshButton } from '../components/ui/RefreshButton.jsx';
import { usePageActions } from '../context/PageActionsContext.jsx';
import { ErrorState } from '../components/observability/ErrorState.jsx';
import { RoleRequestsPanel } from '../components/admin/RoleRequestsPanel.jsx';
import { AccessApprovalsPanel } from '../components/admin/AccessApprovalsPanel.jsx';
import { canEditPlatformAdminSections, canManageUserAccess } from '../lib/permissions.js';
import './AdministrationPage.css';
import { Integrations } from './admin/Integrations.jsx';
import { Collectors } from './admin/Collectors.jsx';
import { Rules } from './admin/Rules.jsx';
import { AdminAuditLog } from './admin/AdminAuditLog.jsx';
import { ADMIN_SECTIONS, sessionUser, Notice, adminToast } from './admin/adminShared.jsx';

/* ------------------------------- Page ------------------------------- */
export const AdministrationPage = ({ section = 'integrations' }) => {
  const navigate = useNavigate();
  const knownSection = new Set([...ADMIN_SECTIONS.map((s) => s.id), 'logs']);
  const active = section === 'hub' ? 'integrations' : (knownSection.has(section) ? section : 'integrations');
  const me = sessionUser();
  const canEditPlatform = canEditPlatformAdminSections(me);
  const canEditUsers = canManageUserAccess(me);
  const peopleSection = active === 'access' || active === 'users';
  const canEdit = peopleSection ? canEditUsers : canEditPlatform;

  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [verification, setVerification] = useState(null);
  const [lastRefresh, setLastRefresh] = useState(null);
  const { setActions, clearActions } = usePageActions();

  const load = useCallback(async () => {
    const miss = [];
    const t = (name, p, fallback) => p.catch(() => { miss.push(name); return fallback; });
    const [creds, schedules, dlq, mqtt, health, scheduler] = await Promise.all([
      t('credentials', api.getCredentials(), null),
      t('schedules', api.getSchedules(), []),
      t('DLQ', api.getCollectorDlq(), null),
      t('MQTT', api.getFacilityMqttStatus(), null),
      t('collector health', api.getCollectorHealth(), null),
      t('scheduler', api.getSchedulerStatus(), null),
    ]);
    if (miss.length >= 6) { setLoadError('Admin services unreachable.'); return; }
    setLoadError(null);
    setData({ providers: creds?.providers || [], schedules: schedules || [], dlq, mqtt, health: health?.providers || [], scheduler, miss });
    setLastRefresh(new Date());
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    setActions(<RefreshButton onClick={load} lastRefreshAt={lastRefresh} label="Refresh admin" />);
    return () => clearActions();
  }, [load, lastRefresh, setActions, clearActions]);

  if (loadError) return <div className="page-stack"><ErrorState variant="panel" message={loadError} onRetry={load} /></div>;
  if (!data) return <BoneyardSkeleton layout="settings" />;

  return (
    <div className="admin-container page-stack">
      {!canEdit && (
        <Notice note={{
          type: 'info',
          text: peopleSection
            ? 'Read-only: you can view the directory but cannot approve, invite, or suspend accounts.'
            : 'Read-only: platform administrator role required to change configuration.',
        }} />
      )}
      {data.miss.length > 0 && <Notice note={{ type: 'error', text: `Could not load ${data.miss.join(', ')}. Refresh the page or open Platform health.` }} />}
      {peopleSection && <RoleRequestsPanel />}
      {peopleSection && (
        <AccessApprovalsPanel
          canEdit={canEdit}
          onNotice={adminToast}
        />
      )}
      {active === 'integrations' && <Integrations navigate={navigate} providers={data.providers} health={data.health} verification={verification} setVerification={setVerification} canEdit={canEdit} reload={load} />}
      {active === 'collectors' && <Collectors {...data} canEdit={canEdit} reload={load} />}
      {active === 'logs' && <AdminAuditLog />}
      {active === 'rules' && <Rules canEdit={canEdit} />}
    </div>
  );
};
