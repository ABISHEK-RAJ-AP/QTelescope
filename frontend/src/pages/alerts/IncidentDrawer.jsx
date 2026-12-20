import React from 'react';
import { DetailDrawer } from '../../components/observability/DetailDrawer.jsx';
import {
  DetailModalBody, DetailModalSection, DetailModalDl, DetailModalRow, DetailModalRelated, DetailModalHero,
} from '../../components/observability/DetailModalLayout.jsx';
import { PageRelatedLink } from '../../components/observability/PageRelatedNav.jsx';
import { parseIncidentTitle } from '../../lib/incidentUi.js';
import { formatBackendTitle } from '../../lib/displayLabels.js';
import { formatIST } from '../../utils/time';
import { SevBadge, StatusBadge } from '../opsShared.jsx';
import { timelineTo } from '../opsHelpers.js';
import { Empty } from '../../components/ui/Empty.jsx';

/** Side drawer with one incident's details. */
export function IncidentDrawer({ incident, open, onClose, onOpenIncident, onViewAlerts, onDiscuss, nav }) {
  return (
    <DetailDrawer
      open={open}
      onClose={onClose}
      title={incident ? (parseIncidentTitle(incident.title).rule || 'Incident') : 'Incident'}
      subtitle={incident ? formatBackendTitle({ backend_id: incident.backend_id }) : undefined}
      headerAside={incident ? <><SevBadge severity={incident.severity} /><StatusBadge status={incident.status} /></> : null}
      size="lg"
      footer={incident && onOpenIncident ? (
        <button type="button" className="btn btn-primary" onClick={() => { onClose(); onOpenIncident(incident.incident_id); }}>Open full workspace</button>
      ) : null}
    >
      {!incident ? (
        <p className="page-hint">Incident not found.</p>
      ) : (
        <DetailModalBody>
          <DetailModalHero note={incident.summary} />
          <DetailModalSection title="Details">
            <DetailModalDl>
              <DetailModalRow label="Incident"><span className="admin-mono">{incident.incident_id}</span></DetailModalRow>
              <DetailModalRow label="Backend">{formatBackendTitle({ backend_id: incident.backend_id })}</DetailModalRow>
              <DetailModalRow label="Alerts">{incident.alert_count}</DetailModalRow>
              <DetailModalRow label="First detected">{formatIST(incident.first_detected_at)}</DetailModalRow>
              <DetailModalRow label="Last detected">{formatIST(incident.last_detected_at)}</DetailModalRow>
              <DetailModalRow label="Owner">{incident.owner || 'No owner'}</DetailModalRow>
              <DetailModalRow label="Resolution">{incident.resolution_notes || <Empty reason="No notes recorded" show />}</DetailModalRow>
            </DetailModalDl>
          </DetailModalSection>
          <DetailModalRelated>
            <PageRelatedLink onClick={() => nav(timelineTo({ backendId: incident.backend_id, at: incident.last_detected_at }))}>Timeline</PageRelatedLink>
            <PageRelatedLink onClick={() => { onViewAlerts(incident.backend_id); }}>View its alerts</PageRelatedLink>
            <PageRelatedLink onClick={() => onDiscuss()}>Discussion ({(incident.comments || []).length})</PageRelatedLink>
          </DetailModalRelated>
        </DetailModalBody>
      )}
    </DetailDrawer>
  );
}
