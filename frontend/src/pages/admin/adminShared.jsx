import { useRef, useEffect } from 'react';
import { X } from 'lucide-react';
import { notifyError, notifySuccess } from '../../lib/toast.js';
import { formatIST } from '../../utils/time.js';

export const TEST_RULE_ID = /^e2e_rule_/i;

export const ADMIN_SECTIONS = [
  { id: 'access', label: 'People & access' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'collectors', label: 'Collectors' },
  { id: 'rules', label: 'Alert rules' },
];

export const FALLBACK_RULE_METRICS = [
  { metric_name: 'T1', label: 'T1 coherence', unit: 'µs', default_operator: '<' },
  { metric_name: 'T2', label: 'T2 dephasing', unit: 'µs', default_operator: '<' },
];
export const OPERATORS = ['<', '<=', '>', '>=', '=='];
export const SEVERITIES = ['CRITICAL', 'WARNING', 'INFO'];
export const EMPTY_RULE = { rule_id: '', backend_id: '', metric_name: 'T1', operator: '<', threshold_value: '', severity: 'WARNING', enabled: true, description: '' };
export const RULE_POLICY_HINT =
  'Each backend has its own rule set. New backends get modality defaults; edit, copy from another backend, or reset anytime.';
export const FRESH_MS = 6 * 3600 * 1000; // telemetry "flowing" = last success within 6h

export function sessionUser() {
  try {
    return JSON.parse(localStorage.getItem('quantum_user') || 'null');
  } catch {
    return null;
  }
}
export const fmtTime = (t) => (t ? formatIST(t) : '—');
export const errText = (e) => String(e?.message || e).replace(/^Error:\s*/, '');

export function Stage({ ok, label, title }) {
  // ok: true | false | null (unknown / not run)
  const cls = ok === true ? 'badge-online' : ok === false ? 'badge-offline' : 'badge-info';
  return <span className={`badge ${cls}`} title={title}>{label}</span>;
}

export function Notice({ note }) {
  if (!note) return null;
  return <div className={`admin-notice admin-notice--${note.type}`} role={note.type === 'error' ? 'alert' : 'status'}>{note.text}</div>;
}

export function adminToast(note) {
  if (!note?.text) return;
  if (note.type === 'error') notifyError(note.text);
  else notifySuccess(note.text);
}


export function Modal({ title, children, footer, onClose }) {
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const card = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    card.current?.focus();
    return () => before?.focus?.();
  }, []);
  return (
    <div className="admin-modal-backdrop" onClick={onClose}>
      <div ref={card} tabIndex={-1} className="admin-modal-card" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="admin-modal-header">
          <div className="admin-modal-title">{title}</div>
          <button type="button" className="admin-modal-close" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="admin-modal-body">{children}</div>
        {footer && <div className="admin-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}
