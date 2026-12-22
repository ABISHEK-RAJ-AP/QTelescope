import React from 'react';
import { Check, Eye } from 'lucide-react';
import { DetailDrawer } from '../../components/observability/DetailDrawer.jsx';
import {
  DetailModalBody, DetailModalSection, DetailModalDl, DetailModalRow, DetailModalRelated, DetailModalHero, DetailModalCallout,
} from '../../components/observability/DetailModalLayout.jsx';
import { PageRelatedLink } from '../../components/observability/PageRelatedNav.jsx';
import { getAlertSignalSpec, isMetricThresholdAlert } from '../../lib/alertSemantics.js';
import { formatMetricValue } from '../../lib/formatMetricValue.js';
import { buildDriftInvestigationLocation } from '../../lib/investigationLinks.js';
import { formatBackendTitle } from '../../lib/displayLabels.js';
import { formatIST } from '../../utils/time';
import { SevBadge, StatusBadge } from '../opsShared.jsx';
import { timelineTo, healthTo } from '../opsHelpers.js';
import { ruleTitle } from './alertsHelpers.js';
import { Empty } from '../../components/ui/Empty.jsx';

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
              <button type="button" className="btn btn-secondary" onClick={() => bulk('acknowledge', [alert])}>
                <Eye size={14} aria-hidden /> Acknowledge
              </button>
            ) : null}
            {alert.status !== 'RESOLVED' && perms.canResolveAlerts ? (
              <button type="button" className="btn btn-primary" onClick={() => bulk('resolve', [alert])}>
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
        const ratio = metricBreach && a.threshold_value > 0
          ? Math.min(1.5, Math.max(0, a.current_value / a.threshold_value))
          : null;
        return (
          <DetailModalBody className="dm-detail--alert">
            <DetailModalHero note={a.message} />
            {ratio != null ? (
              <DetailModalSection title="Threshold vs observed">
                <div className="al-meter al-meter--detail" role="img" aria-label={`Observed ${fmt(a.current_value)}, threshold ${fmt(a.threshold_value)}`}>
                  <span className="al-meter__fill" style={{ width: `${ratio / 1.5 * 100}%` }} />
                  <span className="al-meter__mark" style={{ left: `${100 / 1.5}%` }} />
                </div>
              </DetailModalSection>
            ) : !metricBreach ? (
              <DetailModalSection title="Impact">
                <DetailModalCallout>
                  No numeric threshold comparison is available for this alert.
                </DetailModalCallout>
              </DetailModalSection>
            ) : null}
            <DetailModalSection title="Details">
              <DetailModalDl>
                <DetailModalRow label="Alert"><span className="admin-mono">{a.alert_id}</span></DetailModalRow>
                {metricBreach ? (
                  <>
                    <DetailModalRow label="Observed">{fmt(a.current_value)}</DetailModalRow>
                    <DetailModalRow label={signal?.dir === 'above' ? 'Maximum' : 'Minimum'}>{fmt(a.threshold_value)}</DetailModalRow>
                  </>
                ) : null}
                <DetailModalRow label="Backend">{formatBackendTitle({ backend_id: a.backend_id })}</DetailModalRow>
                <DetailModalRow label="Resource">{a.resource_type} · {a.resource_id}</DetailModalRow>
                <DetailModalRow label="Detected">{formatIST(a.detected_at)}</DetailModalRow>
                <DetailModalRow label="Acknowledged by">{a.acknowledged_by || <Empty reason="Not acknowledged" show />}</DetailModalRow>
                <DetailModalRow label="Resolved">{a.resolved_at ? formatIST(a.resolved_at) : '—'}</DetailModalRow>
                <DetailModalRow label="Related incident">
                  {inc ? <button type="button" className="al-link" onClick={() => { onClose(); onOpenIncident(inc.incident_id); }}>{inc.title} ({inc.status})</button> : 'None linked'}
                </DetailModalRow>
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
