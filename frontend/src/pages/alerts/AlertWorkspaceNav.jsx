import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { mergeScopeSearch, parseScopeSearch } from '../../lib/appScopeQuery.js';
import '../AlertsEvents.css';

const VIEWS = [
  ['alerts', 'Active alerts'],
  ['warnings', 'Warnings'],
  ['incidents', 'Incidents'],
];

export function AlertWorkspaceNav({ view }) {
  const { search } = useLocation();
  const active = view === 'incidents' ? view : parseScopeSearch(search).severity === 'WARNING' ? 'warnings' : 'alerts';

  return (
    <nav className="al-view-switch" aria-label="Alerts workspace">
      {VIEWS.map(([key, label]) => {
        const params = mergeScopeSearch(search, { alertId: '', severity: '', status: '' });
        params.delete('view');
        if (key !== 'incidents') {
          params.set('view', 'alerts');
          if (key === 'warnings') params.set('severity', 'WARNING');
          params.set('status', 'ACTIVE');
        }
        return (
          <Link
            key={key}
            className={`al-view-switch__btn${active === key ? ' is-active' : ''}`}
            aria-current={active === key ? 'page' : undefined}
            to={{ pathname: key === 'incidents' ? '/app/alerts/incidents' : '/app/alerts', search: params.toString() }}
          >
            <span className="al-view-switch__label">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
