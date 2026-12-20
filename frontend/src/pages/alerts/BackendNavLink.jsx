import React from 'react';

export function BackendNavLink({
  backendId,
  label,
  onOpen,
  onFilter,
  stopRow,
}) {
  if (!backendId) return label || '—';
  const text = label || backendId;
  return (
    <button
      type="button"
      className="al-backend-link"
      title="Open backend workspace (Alt+click: filter this list)"
      onClick={(e) => {
        stopRow?.(e);
        if (e.altKey) {
          onFilter(backendId);
          return;
        }
        onOpen(backendId);
      }}
      onAuxClick={(e) => {
        if (e.button === 1) {
          e.preventDefault();
          stopRow?.(e);
          onOpen(backendId);
        }
      }}
    >
      {text}
    </button>
  );
}
