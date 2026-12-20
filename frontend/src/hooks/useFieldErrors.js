import { useCallback, useState } from 'react';

/**
 * Inline validation: a field shows its problem after blur, or after a failed submit.
 * `problems` maps field name -> message or null, computed by the caller on every render.
 */
export function useFieldErrors(problems) {
  const [touched, setTouched] = useState({});
  const touch = useCallback((name) => setTouched((t) => (t[name] ? t : { ...t, [name]: true })), []);
  const shown = (name) => (touched[name] || touched.all ? problems[name] || null : null);
  const valid = !Object.values(problems).some(Boolean);
  /** Call from onSubmit: reveals every error and focuses the first invalid field. Returns true when valid. */
  const check = (ids = {}) => {
    if (valid) return true;
    setTouched({ all: true });
    const first = Object.keys(problems).find((k) => problems[k]);
    const el = first && ids[first] ? document.getElementById(ids[first]) : null;
    if (el) el.focus();
    return false;
  };
  return { shown, touch, check, valid };
}
