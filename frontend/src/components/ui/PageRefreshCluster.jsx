import React, { useCallback } from 'react';
import { RefreshCw } from 'lucide-react';
import { formatISTTime } from '../../utils/time';
import { invalidateApiGetCache } from '../../services/api';

/** Center header refresh — last load time on hover/focus only (IST clock stays in header trailing). */
export function PageRefreshCluster({ onClick, lastRefreshAt = null, label = 'Refresh', bustCache = true }) {
  const stamp = lastRefreshAt ? formatISTTime(lastRefreshAt) : '—';
  const aria = lastRefreshAt ? `${label} · last loaded ${stamp}` : label;

  const handleClick = useCallback((e) => {
    if (bustCache) invalidateApiGetCache('');
    onClick?.(e);
  }, [bustCache, onClick]);

  return (
    <button
      type="button"
      className="btn btn-secondary btn-icon-only"
      onClick={handleClick}
      title={aria}
      aria-label={aria}
    >
      <RefreshCw size={14} aria-hidden />
    </button>
  );
}
