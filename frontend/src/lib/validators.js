// Client-side checks that give instant feedback. The server stays the authority and re-validates.
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1']);

/** Empty is allowed unless `required`. @returns {string|null} */
export function emailProblem(value, { required = false } = {}) {
  const v = (value || '').trim();
  if (!v) return required ? 'Enter an email address.' : null;
  if (v.length > 254) return 'Email address is too long.';
  return EMAIL_RE.test(v) ? null : 'Enter a valid email address, for example name@organisation.org.';
}

/** Mirrors alert_notifier.webhook_url_problem. @returns {string|null} */
export function webhookProblem(value, allowedHosts = []) {
  const v = (value || '').trim();
  if (!v) return 'Enter the webhook URL.';
  let url;
  try { url = new URL(v); } catch { return 'Enter a full URL starting with https://.'; }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'Enter a full URL starting with https://.';
  if (LOOPBACK.has(host)) return null;
  if (url.protocol !== 'https:') return 'Use https. Plain http is only allowed for localhost.';
  if (allowedHosts.length && !allowedHosts.some((h) => host === h || host.endsWith(`.${h.replace(/^\./, '')}`))) {
    return `${host} is not an allowed host. Allowed: ${allowedHosts.join(', ')}.`;
  }
  return null;
}

export function quietHoursProblem(start, end) {
  if (!HHMM.test(start || '') || !HHMM.test(end || '')) return 'Enter both times as HH:MM.';
  return start === end ? 'Start and end must be different.' : null;
}

export function maxLengthProblem(value, max, label = 'This field') {
  return (value || '').length > max ? `${label} must be ${max} characters or fewer.` : null;
}

/** Generic http(s) URL check; the server additionally blocks unsafe/private targets. @returns {string|null} */
export function urlProblem(value, { required = false } = {}) {
  const v = (value || '').trim();
  if (!v) return required ? 'Enter the URL.' : null;
  let url;
  try { url = new URL(v); } catch { return 'Enter a full URL, for example https://qpu.example.org/api.'; }
  return url.protocol === 'http:' || url.protocol === 'https:' ? null : 'The URL must start with http:// or https://.';
}

/** Whole-number range check for numeric inputs. @returns {string|null} */
export function intProblem(value, { min = 0, max = Number.MAX_SAFE_INTEGER, label = 'Value' } = {}) {
  const v = String(value ?? '').trim();
  if (v === '') return `${label} is required.`;
  const n = Number(v);
  if (!Number.isInteger(n)) return `${label} must be a whole number.`;
  if (n < min) return `${label} must be at least ${min}.`;
  if (n > max) return `${label} must be at most ${max.toLocaleString('en-US')}.`;
  return null;
}
