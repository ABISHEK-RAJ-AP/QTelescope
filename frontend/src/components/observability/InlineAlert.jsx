import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import './inlineAlert.css';

const ICON = { success: CheckCircle2, info: Info, warning: AlertTriangle, error: AlertCircle };

/** A message beside the thing it is about. `error` is announced at once; the rest politely. */
export function InlineAlert({ tone = 'info', title, children, action }) {
  const Icon = ICON[tone];
  return (
    <div className={`inline-alert inline-alert--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon size={16} aria-hidden />
      <div className="inline-alert__body">{title ? <strong>{title}</strong> : null}{children}</div>
      {action}
    </div>
  );
}
