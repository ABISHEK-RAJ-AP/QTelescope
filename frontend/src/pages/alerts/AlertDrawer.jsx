import React from 'react';
import { Check, Eye } from 'lucide-react';
import { DetailDrawer } from '../../components/observability/DetailDrawer.jsx';
import {
  DetailModalBody, DetailModalSection, DetailModalDl, DetailModalRow, DetailModalRelated, DetailModalHero,
} from '../../components/observability/DetailModalLayout.jsx';
import { PageRelatedLink } from '../../components/observability/PageRelatedNav.jsx';
import { getAlertSignalSpec, isMetricThresholdAlert } from '../../lib/alertSemantics.js';
import { formatMetricValue } from '../../lib/formatMetricValue.js';
import { buildDriftInvestigationLocation } from '../../lib/investigationLinks.js';
import { formatBackendTitle } from '../../lib/displayLabels.js';
import { formatIST } from '../../utils/time';
import { SevBadge, StatusBadge } from '../opsShared.jsx';
import { timelineTo, healthTo, qubitOf } from '../opsHelpers.js';
import { ruleTitle } from './alertsHelpers.js';

const FETCH_LIMIT = 500; // API max for /alerts

/** Side drawer with one alert's details and respond actions. */
export function AlertDrawer({
  drawerId, alert, alertDetail, relatedIncident, perms, onClose, onOpenAlertWorkspace, onOpenIncident, onOpenBackend, onDiscuss, bulk, nav,
}) {
  return (
    <DetailDrawer
      open={!!drawerId}
      onClose={onClose}
      title={alert ? ruleTitle(alert.alert_type) : 'Alert'}
      subtitle={alert ? formatBackendTitle({ backend_id: alert.backend_id }) : undefined}
      headerAside={alert ? <><SevBadge severity={alert.severity} /><StatusBadge status={alert.status} /></> : null}
      size="lg"
      footer={alert ? (
        <div className="detail-drawer__foot-actions">
          <div className="detail-drawer__foot-secondary">
            {onOpenAlertWorkspace ? (
              <button type="button" className="btn btn-secondary" onClick={() => { onClose(); onOpenAlertWorkspace(alert.alert_id); }}>
                Open full workspace
              </button>
            ) : null}
          </div>
          <div className="detail-drawer__foot-respond" aria-label="Respond">
            {alert.status === 'ACTIVE' && perms.canAckAlerts ? (
              <button type="button" className="btn btn-primary" onClick={() => bulk('acknowledge', [alert])}>
                <Eye size={14} aria-hidden /> Acknowledge
              </button>
            ) : null}
            {alert.status !== 'RESOLVED' && perms.canResolveAlerts ? (
              <button type="button" className="btn btn-secondary" onClick={() => bulk('resolve', [alert])}>
                <Check size={14} aria-hidden /> Resolve
              </button>
            ) : alert.status === 'RESOLVED' ? (
              <span className="page-hint">Already resolved.</span>
            ) : !perms.canAckAlerts && !perms.canResolveAlerts ? (
              <span className="page-hint">Read-only.</span>
            ) : null}
          </div>
        </div>
      ) : null}
    >
      {!alert ? (
        <p className="page-hint">Alert {drawerId} is outside the loaded set (may be older than the newest {FETCH_LIMIT}). Open it from the list when listed.</p>
      ) : (() => {
        const a = alert; const inc = relatedIncident(a);
        const metricBreach = isMetricThresholdAlert(a);
        const signal = getAlertSignalSpec(a);
        const fmt = (v) => formatMetricValue(v, { decimals: signal?.decimals ?? 1, unit: signal?.unit });
        return (
          <DetailModalBody className="dm-detail--alert">
            {metricBreach ? (
              <div className="al-compare">
                <div><span>Observed</span><strong className="al-compare__bad">{fmt(a.current_value)}</strong></div>
                <div><span>{signal?.dir === 'above' ? 'Allowed maximum' : 'Required minimum'}</span><strong>{fmt(a.threshold_value)}</strong></div>
              </div>
            ) : (
              <DetailModalHero note={a.message} />
            )}
            <DetailModalSection title="Details">
              <DetailModalDl>
                <DetailModalRow label="Resource">{qubitOf(a) || a.resource_id}</DetailModalRow>
                <DetailModalRow label="Detected">{formatIST(a.detected_at)}</DetailModalRow>
                {a.acknowledged_by ? <DetailModalRow label="Acknowledged by">{a.acknowledged_by}</DetailModalRow> : null}
                {a.resolved_at ? <DetailModalRow label="Resolved">{formatIST(a.resolved_at)}</DetailModalRow> : null}
                {inc ? (
                  <DetailModalRow label="Incident">
                    <button type="button" className="al-link" onClick={() => { onClose(); onOpenIncident(inc.incident_id); }}>{inc.title} ({inc.status})</button>
                  </DetailModalRow>
                ) : null}
              </DetailModalDl>
            </DetailModalSection>
            <DetailModalRelated>
              <PageRelatedLink onClick={() => nav(timelineTo({ backendId: a.backend_id, alertId: a.alert_id, at: a.detected_at }))}>Timeline</PageRelatedLink>
              <PageRelatedLink onClick={() => nav(healthTo(a.backend_id))}>Resource health</PageRelatedLink>
              <PageRelatedLink onClick={() => onOpenBackend(a.backend_id)}>Backend qubits</PageRelatedLink>
              <PageRelatedLink onClick={() => nav(buildDriftInvestigationLocation({ backendId: a.backend_id }))}>Drift</PageRelatedLink>
              <PageRelatedLink onClick={() => onDiscuss()}>Discussion ({(alertDetail?.comments || []).length})</PageRelatedLink>
            </DetailModalRelated>
          </DetailModalBody>
        );
      })()}
    </DetailDrawer>
  );
}
