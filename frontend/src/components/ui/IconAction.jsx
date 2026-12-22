import React from 'react';
import './IconAction.css';

/** Icon-only action; the label shows on hover or keyboard focus. */
export function IconAction({ icon: Icon, label, tone, count, className = '', ...props }) {
  return (
    <button type="button" className={`ia${tone ? ` ia--${tone}` : ''}${className ? ` ${className}` : ''}`} aria-label={label} data-tip={label} {...props}>
      <Icon size={16} aria-hidden />
      {count ? <span className="ia__n">{count}</span> : null}
    </button>
  );
}
