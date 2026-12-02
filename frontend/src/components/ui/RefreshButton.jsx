import React, { useCallback } from 'react';
import { RefreshCw } from 'lucide-react';
import { formatISTTime } from '../../utils/time';
import { invalidateApiGetCache } from '../../services/api';

/** Icon refresh — last load time on hover/focus only (header already shows live IST clock). */
export function RefreshButton({
  onClick,
  lastRefreshAt = null,
  label = 'Refresh',
  className = '',
  bustCache = true,
}) {
  const title = lastRefreshAt
    ? `${label} · last loaded ${formatISTTime(lastRefreshAt)}`
    : label;

  const handleClick = useCallback((e) => {
    if (bustCache) invalidateApiGetCache('');
    onClick?.(e);
  }, [bustCache, onClick]);

  return (
    <button
      type="button"
      className={`btn btn-secondary btn-icon-only ${className}`.trim()}
      onClick={handleClick}
      title={title}
      aria-label={title}
    >
      <RefreshCw size={14} aria-hidden />
    </button>
  );
}
