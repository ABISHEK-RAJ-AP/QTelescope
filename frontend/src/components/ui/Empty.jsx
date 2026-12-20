import React from 'react';
/** Placeholder for a value the source did not report. Dash for dense cells; `label` + `show` for a worded state. */
export function Empty({ reason = 'Not reported', label, show = false }) {
  if (show) return <span className="qt-empty qt-empty--text">{label || reason}</span>;
  return (
    <span className="qt-empty" title={reason}>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{reason}</span>
    </span>
  );
}
