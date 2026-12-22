/** Provider → backend dependencies. Every item is a link: the collector, or the backend's workspace. */
import React from 'react';
import { Link } from 'react-router-dom';
import { buildBackendDetailsPath } from '../../../lib/investigationLinks.js';

export function statusTone(status) {
  const s = (status || '').toUpperCase();
  if (['OK', 'ONLINE', 'OPERATIONAL', 'ACTIVE', 'IDLE', 'AVAILABLE'].includes(s)) return 'ok';
  if (['WARNING', 'DEGRADED', 'MAINTENANCE', 'CALIBRATING', 'BUSY', 'SKIPPED'].includes(s)) return 'warn';
  if (['ERROR', 'OFFLINE', 'CRITICAL', 'FAILED', 'DOWN'].includes(s)) return 'bad';
  return 'unknown';
}

export function DependencyGraph({ platformData }) {
  const links = platformData?.dependency_links || [];
  if (!links.length) {
    return <p className="page-hint">No provider–backend links yet. Run collectors or check Administration → Collectors.</p>;
  }
  return (
    <ul className="dep-map">
      {links.map((row) => {
        const backends = row.backends || [];
        const alerts = backends.reduce((n, b) => n + (b.active_alerts || 0), 0);
        const tone = statusTone(row.collector_status);
        return (
          <li key={row.provider_id} className={`dep-map__group dep-map__group--${tone}`}>
            <Link to="/app/admin/collectors" className="dep-map__provider" title="Open collectors">
              <span className={`dep-dot dep-dot--${tone}`} aria-hidden />
              <strong>{row.provider_id}</strong>
              <span className="dep-map__meta">Collector {row.collector_status || 'not run'} · {backends.length} backend{backends.length === 1 ? '' : 's'}{alerts ? ` · ${alerts} alert${alerts === 1 ? '' : 's'}` : ''}</span>
            </Link>
            <ul className="dep-map__backends">
              {backends.map((b) => (
                <li key={b.backend_id}>
                  <Link to={buildBackendDetailsPath(b.backend_id)} className="dep-map__backend" title={`${b.operational_status || 'No status'} · ${b.active_alerts || 0} active alerts`}>
                    <span className={`dep-dot dep-dot--${statusTone(b.operational_status)}`} aria-hidden />
                    <span className="dep-map__name">{b.backend_name || b.backend_id}</span>
                    <span className="sr-only">{b.operational_status || 'No status'}</span>
                    {b.active_alerts ? <span className="dep-map__alerts">{b.active_alerts}<span className="sr-only"> active alerts</span></span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}
