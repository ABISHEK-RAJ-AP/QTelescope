/** Same-origin /api/v1 — Vite dev server proxies to the FastAPI backend. */
import { emitSessionExpired, isPublicAuthEndpoint } from '../lib/sessionAuth.js';
import { attachApiError, parseApiFailure } from '../lib/apiErrors.js';

export const BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';

/** Client GET cache (stale-while-revalidate) — survives React route unmounts. */
const _apiGetCache = new Map();
const _inflight = new Map();

const NO_CACHE_PREFIXES = ['/auth/', '/users/me'];

function ttlForEndpoint(endpoint) {
  const path = endpoint.split('?')[0];
  if (NO_CACHE_PREFIXES.some((p) => path.startsWith(p))) return 0;
  if (path === '/backends' || path.startsWith('/backends/status-all')) return 60_000;
  if (path.startsWith('/fleet/')) return 30_000;
  if (path.startsWith('/alerts/summary')) return 25_000;
  if (path.startsWith('/health/vector')) return 45_000;
  if (path.startsWith('/health/coherence')) return 45_000;
  if (path === '/queues' || path.startsWith('/queues/')) return 30_000;
  if (path === '/calibration' || path.startsWith('/calibration/')) return 45_000;
  if (path.startsWith('/operations/')) return 25_000;
  if (path.startsWith('/reports/batch')) return 45_000;
  if (path.startsWith('/drift')) return 30_000;
  if (path.startsWith('/environment')) return 30_000;
  return 30_000;
}

export function peekApiCache(endpoint) {
  const hit = _apiGetCache.get(endpoint);
  if (!hit) return undefined;
  if (hit.staleUntil > Date.now()) return hit.data;
  return undefined;
}

export function invalidateApiGetCache(prefix = '') {
  if (!prefix) {
    _apiGetCache.clear();
    _inflight.clear();
    return;
  }
  for (const key of [..._apiGetCache.keys()]) {
    if (key.startsWith(prefix)) _apiGetCache.delete(key);
  }
  for (const key of [..._inflight.keys()]) {
    if (key.startsWith(prefix)) _inflight.delete(key);
  }
}

function storeCacheEntry(endpoint, data, ttlMs, staleMs) {
  const now = Date.now();
  _apiGetCache.set(endpoint, {
    data,
    expires: now + ttlMs,
    staleUntil: now + staleMs,
  });
}

function revalidateCached(endpoint, ttlMs, staleMs) {
  if (_inflight.has(endpoint)) return;
  const run = fetchApiRaw(endpoint)
    .then((data) => {
      storeCacheEntry(endpoint, data, ttlMs, staleMs);
      return data;
    })
    .finally(() => _inflight.delete(endpoint));
  _inflight.set(endpoint, run);
}

export async function fetchApiCached(endpoint, { ttlMs, force = false, staleMs } = {}) {
  const ttl = ttlMs ?? ttlForEndpoint(endpoint);
  const stale = staleMs ?? ttl * 3;
  if (ttl <= 0) return fetchApiRaw(endpoint);

  const now = Date.now();
  if (!force) {
    const hit = _apiGetCache.get(endpoint);
    if (hit?.expires > now) return hit.data;
    if (hit?.staleUntil > now) {
      revalidateCached(endpoint, ttl, stale);
      return hit.data;
    }
  }

  if (_inflight.has(endpoint)) return _inflight.get(endpoint);

  const p = fetchApiRaw(endpoint)
    .then((data) => {
      storeCacheEntry(endpoint, data, ttl, stale);
      _inflight.delete(endpoint);
      return data;
    })
    .catch((err) => {
      _inflight.delete(endpoint);
      const hit = _apiGetCache.get(endpoint);
      if (hit) return hit.data;
      throw err;
    });
  _inflight.set(endpoint, p);
  return p;
}

export function sessionAuthHeaders() {
  try {
    const raw = localStorage.getItem('quantum_user');
    if (!raw) return {};
    const user = JSON.parse(raw);
    const headers = {};
    if (user?.role) headers['X-User-Role'] = user.role;
    if (user?.token) headers.Authorization = `Bearer ${user.token}`;
    return headers;
  } catch {
    /* ignore */
  }
  return {};
}

async function fetchApiRaw(endpoint, options = {}) {
  const { headers: optHeaders, body, ...rest } = options;
  const headers = {
    ...sessionAuthHeaders(),
    ...optHeaders,
  };
  // Only claim JSON when a body is sent — empty application/json can 400 on some stacks.
  if (body !== undefined && body !== null && headers['Content-Type'] == null && headers['content-type'] == null) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    ...rest,
    body,
    headers,
  });

  if (!res.ok) {
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    const requestId = res.headers.get('X-Request-Id') || '';
    const parsed = parseApiFailure(res.status, body, requestId);
    if (res.status === 401 && !isPublicAuthEndpoint(endpoint)) {
      emitSessionExpired('unauthorized');
      // Session cleared + App remounts login; reject without leaving a raw unhandled string.
      const err = attachApiError(new Error(parsed.message), {
        status: 401,
        requestId: parsed.requestId,
        code: parsed.code || 'SESSION_EXPIRED',
      });
      err.sessionExpired = true;
      throw err;
    }
    throw attachApiError(new Error(parsed.message), {
      status: res.status,
      requestId: parsed.requestId,
      code: parsed.code,
    });
  }

  return res.json();
}

export async function fetchApi(endpoint, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const bypass = options.bypassCache === true || options.cache === false;
  if (method === 'GET' && options.body == null && !bypass) {
    const ttl = options.ttlMs ?? ttlForEndpoint(endpoint);
    if (ttl > 0) {
      return fetchApiCached(endpoint, { ttlMs: ttl, force: options.force === true });
    }
  }
  const data = await fetchApiRaw(endpoint, options);
  if (method !== 'GET' && method !== 'HEAD' && !endpoint.startsWith('/auth/')) {
    if (
      endpoint.includes('run-collection')
      || endpoint.includes('auto-discover')
      || endpoint.includes('/import')
      || endpoint.includes('/credentials')
      || endpoint.includes('ibm-token')
    ) {
      invalidateApiGetCache('');
    } else {
      const slash = endpoint.indexOf('/', 1);
      invalidateApiGetCache(slash > 0 ? endpoint.slice(0, slash) : endpoint.split('?')[0]);
    }
  }
  return data;
}

/** HTML/CSV report downloads — bearer auth, same-origin cookies. */
export async function fetchReportExport(queryString) {
  const res = await fetch(`${BASE_URL}/reports/export?${queryString}`, {
    credentials: 'same-origin',
    headers: sessionAuthHeaders(),
  });
  if (!res.ok) {
    let detail = `Server returned ${res.status}`;
    try {
      const body = await res.json();
      detail = body?.error?.message || body?.detail || detail;
    } catch {
      /* HTML or empty body */
    }
    throw new Error(detail);
  }
  return res;
}

export const api = {
  // Authentication & Security CAPTCHA
  getCaptcha: () => fetchApi('/auth/captcha'),
  verifyCaptcha: (captchaId, captchaCode) => fetchApi('/auth/verify-captcha', { method: 'POST', body: JSON.stringify({ captcha_id: captchaId, captcha_code: captchaCode }) }),
  login: (credentials) => fetchApi('/auth/login', { method: 'POST', body: JSON.stringify(credentials) }),
  loginMfa: (payload) => fetchApi('/auth/login/mfa', { method: 'POST', body: JSON.stringify(payload) }),
  forgotPassword: (payload) => fetchApi('/auth/password/forgot', { method: 'POST', body: JSON.stringify(payload) }),
  remindUsername: (payload) => fetchApi('/auth/username/remind', { method: 'POST', body: JSON.stringify(payload) }),
  resetPassword: (payload) => fetchApi('/auth/password/reset', { method: 'POST', body: JSON.stringify(payload) }),
  changePassword: (payload) => fetchApi('/users/me/password', { method: 'POST', body: JSON.stringify(payload) }),
  getMe: () => fetchApi('/auth/me'),
  register: (payload) => fetchApi('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  registerSendOtp: (payload) => fetchApi('/auth/register/send-otp', { method: 'POST', body: JSON.stringify(payload) }),
  registerConfirm: (payload) => fetchApi('/auth/register/confirm', { method: 'POST', body: JSON.stringify(payload) }),
  getRegistrationOptions: () => fetchApi('/auth/registration-options'),
  setUserAccountStatus: (username, accountStatus) =>
    fetchApi(`/users/${encodeURIComponent(username)}/account-status`, {
      method: 'PATCH',
      body: JSON.stringify({ account_status: accountStatus }),
    }),
  inviteUser: (body) =>
    fetchApi('/users/invite', { method: 'POST', body: JSON.stringify(body) }),
  getRoleRequests: () => fetchApi('/access/role-requests', { bypassCache: true }),
  requestRole: (body) => fetchApi('/access/role-requests', { method: 'POST', body: JSON.stringify(body) }),
  decideRoleRequest: (id, body) => fetchApi(`/access/role-requests/${encodeURIComponent(id)}/decision`, { method: 'POST', body: JSON.stringify(body) }),
  getBenchmarkSummary: () => fetchApi('/benchmarks/summary'),
  getBenchmarkHistory: (backendId, metric, days) => fetchApi(`/benchmarks/history?backend_id=${encodeURIComponent(backendId)}&metric=${metric}&days=${days}`),
  getBenchmarkResults: () => fetchApi('/benchmarks/results', { bypassCache: true }),
  addBenchmarkResults: (items) => fetchApi('/benchmarks/results', { method: 'POST', body: JSON.stringify({ items }) }),
  deleteBenchmarkResult: (id) => fetchApi(`/benchmarks/results/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  getConfigStatus: () => fetchApi('/auth/config-status'),
  logout: () => fetchApi('/auth/logout', { method: 'POST', body: '{}' }),
  issueStreamTicket: () => fetchApi('/auth/stream-ticket', { method: 'POST' }),
  getUserProfile: () => fetchApi('/users/me'),
  patchUserProfile: (body) => fetchApi('/users/me', { method: 'PATCH', body: JSON.stringify(body) }),
  getUserPreferences: () => fetchApi('/users/me/preferences'),
  patchUserPreferences: (body) => fetchApi('/users/me/preferences', { method: 'PATCH', body: JSON.stringify(body) }),
  listUsers: () => fetchApi('/users'),
  assignUserRole: (username, role) => fetchApi(`/users/${encodeURIComponent(username)}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }),
  getMfaStatus: () => fetchApi('/users/me/mfa/status'),
  startMfaEnroll: () => fetchApi('/users/me/mfa/enroll/start', { method: 'POST' }),
  confirmMfaEnroll: (code) => fetchApi('/users/me/mfa/enroll/confirm', { method: 'POST', body: JSON.stringify({ code }) }),
  disableMfa: (code) => fetchApi('/users/me/mfa/disable', { method: 'POST', body: JSON.stringify({ code }) }),
  getRolesCatalog: () => fetchApi('/users/roles/catalog'),
  getRolePermissionCatalog: () => fetchApi('/users/roles/permissions'),
  patchCustomRole: (roleId, body) => fetchApi(`/users/roles/${encodeURIComponent(roleId)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  listNotificationChannels: () => fetchApi('/notification-channels'),
  saveNotificationChannel: (body, id) => fetchApi(id ? `/notification-channels/${encodeURIComponent(id)}` : '/notification-channels', { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) }),
  deleteNotificationChannel: (id) => fetchApi(`/notification-channels/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  testNotificationChannel: (id) => fetchApi(`/notification-channels/${encodeURIComponent(id)}/test`, { method: 'POST' }),
  getMySessions: () => fetchApi('/users/me/sessions'),
  revokeOtherSessions: () => fetchApi('/users/me/sessions/revoke-others', { method: 'POST' }),
  revokeSession: (sessionId) => fetchApi(`/users/me/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }),
  getProvenance: () => fetchApi('/admin/provenance'),
  getPlatformDataMode: () => fetchApi('/admin/platform-data-mode'),
  setPlatformDataMode: (mode, applyFleet = true) => fetchApi('/admin/platform-data-mode', {
    method: 'PATCH',
    body: JSON.stringify({ mode, apply_fleet: applyFleet }),
  }),
  applyRigettiDemoProfile: (applyFleet = true) => fetchApi('/admin/demo-profiles/rigetti-108q/apply', {
    method: 'POST',
    body: JSON.stringify({ apply_fleet: applyFleet }),
  }),
  getCollectorHealth: () => fetchApi('/admin/collector-health'),
  getCollectorExecutions: ({
    limit = 50,
    providerId = '',
    since = '',
    until = '',
    status = '',
    useDefaultWindow = true,
  } = {}) => {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (providerId) qs.set('provider_id', providerId);
    let sinceVal = since;
    if (!sinceVal && useDefaultWindow) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - 30);
      sinceVal = d.toISOString();
    }
    if (sinceVal) qs.set('since', sinceVal);
    if (until) qs.set('until', until);
    if (status) qs.set('status', status);
    return fetchApi(`/admin/collector-executions?${qs}`);
  },
  getIngestionQuality: (limit = 30, providerId = '', { since = '', until = '' } = {}) => {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (providerId) qs.set('provider_id', providerId);
    if (since) qs.set('since', since);
    if (until) qs.set('until', until);
    return fetchApi(`/admin/ingestion-quality?${qs}`);
  },
  getAuditLog: ({ limit = 100, action = '', actor = '', q = '' } = {}) => {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (action) qs.set('action', action);
    if (actor) qs.set('actor', actor);
    if (q) qs.set('q', q);
    return fetchApi(`/admin/audit-log?${qs}`);
  },
  getAppLogs: ({
    limit = 100,
    q = '',
    requestId = '',
    backendId = '',
    providerId = '',
    severity = '',
    since = '',
    until = '',
  } = {}) => {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (q) qs.set('q', q);
    if (requestId) qs.set('request_id', requestId);
    if (backendId) qs.set('backend_id', backendId);
    if (providerId) qs.set('provider_id', providerId);
    if (severity) qs.set('severity', severity);
    if (since) qs.set('since', since);
    if (until) qs.set('until', until);
    return fetchApi(`/admin/app-logs?${qs}`);
  },
  getCollectorDlq: (limit = 30) => fetchApi(`/admin/collector-dlq?limit=${limit}`),
  getAdapterVerification: () => fetchApi('/admin/adapters/verification'),
  getFacilityMqttStatus: () => fetchApi('/admin/facility/mqtt-status'),

  // Admin & Summary
  getSummary: () => fetchApi('/admin/summary'),
  getDataSources: () => fetchApi('/admin/data-sources'),
  getSchedules: () => fetchApi('/admin/collection-schedules'),
  getCollectionSchedules: () => fetchApi('/admin/collection-schedules'),
  updateSchedule: (data) => fetchApi('/admin/collection-schedules', { method: 'PUT', body: JSON.stringify(data) }),
  updateCollectionSchedule: (id, data) => fetchApi('/admin/collection-schedules', { method: 'PUT', body: JSON.stringify({ schedule_id: id, ...data }) }),
  saveIbmToken: (token) => fetchApi('/admin/ibm-token', { method: 'POST', body: JSON.stringify({ token }) }),
  getCredentials: () => fetchApi('/admin/credentials'),
  checkIntegration: (providerId, data) => fetchApi('/admin/integrations/check', { method: 'POST', body: JSON.stringify({ provider_id: providerId, ...data }) }),
  getReservations: (id) => fetchApi(`/backends/${encodeURIComponent(id)}/reservations`),
  listBookings: () => fetchApi('/reservations'),
  createBooking: (body) => fetchApi('/reservations', { method: 'POST', body: JSON.stringify(body) }),
  moveBooking: (id, state, comment = '') => fetchApi(`/reservations/${encodeURIComponent(id)}/transition`, { method: 'POST', body: JSON.stringify({ state, comment }) }),
  checkInBooking: (id) => fetchApi(`/reservations/${encodeURIComponent(id)}/check-in`, { method: 'POST' }),
  getBookingPolicy: () => fetchApi('/controls/policy'),
  saveBookingPolicy: (body) => fetchApi('/controls/policy', { method: 'PUT', body: JSON.stringify(body) }),
  checkBooking: (body) => fetchApi('/controls/check', { method: 'POST', body: JSON.stringify(body) }),
  getBookableDevices: () => fetchApi('/controls/resources'),
  getMeteredUsage: (days) => fetchApi(`/controls/usage?days=${days}`),
  getMeteredUsageCsv: async (days) => {
    const res = await fetch(`${BASE_URL}/controls/usage.csv?days=${days}`, { headers: sessionAuthHeaders() });
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    return res.text();
  },
  saveCredentials: (providerId, data) => fetchApi('/admin/credentials', { method: 'POST', body: JSON.stringify({ provider_id: providerId, ...data }) }),
  triggerAutoDiscovery: () => fetchApi('/admin/auto-discover', { method: 'POST' }),
  runCollection: () => fetchApi('/admin/run-collection', { method: 'POST' }),
  purgeCollectorDlq: () => fetchApi('/admin/collector-dlq', { method: 'DELETE' }),
  getAlertRuleMetrics: () => fetchApi('/admin/alert-rule-metrics'),
  getAlertRules: (backendId) => fetchApi(`/admin/alert-rules?backend_id=${encodeURIComponent(backendId)}`),
  createAlertRule: (data) => fetchApi('/admin/alert-rules', { method: 'POST', body: JSON.stringify(data) }),
  updateAlertRule: (ruleId, data) => fetchApi(`/admin/alert-rules/${ruleId}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteAlertRule: (ruleId) => fetchApi(`/admin/alert-rules/${ruleId}`, { method: 'DELETE' }),
  copyAlertRules: (data) => fetchApi('/admin/alert-rules/copy', { method: 'POST', body: JSON.stringify(data) }),
  resetAlertRules: (backendId) => fetchApi(`/admin/alert-rules/reset/${encodeURIComponent(backendId)}`, { method: 'POST' }),
  getAlertThresholds: (backendId) => fetchApi(
    backendId ? `/admin/alert-thresholds?backend_id=${encodeURIComponent(backendId)}` : '/admin/alert-thresholds',
  ),

  // Device capability sheets
  getDeviceCapabilityCoverage: () => fetchApi('/device-capabilities/coverage'),
  getDeviceCapabilities: ({
    backend_id,
    include_qubits = true,
    include_gates = true,
    include_jobs = false,
  } = {}) => {
    const q = new URLSearchParams();
    if (backend_id) q.set('backend_id', backend_id);
    q.set('include_qubits', String(include_qubits));
    q.set('include_gates', String(include_gates));
    q.set('include_jobs', String(include_jobs));
    return fetchApi(`/device-capabilities/devices?${q}`);
  },
  getDeviceCapability: (backendId, include_jobs = true) =>
    fetchApi(`/device-capabilities/devices/${encodeURIComponent(backendId)}?include_jobs=${include_jobs}`),

  // Backends
  getBackends: (opts = {}) => fetchApi('/backends', { force: opts.force === true }),
  getBackendsCached: (ttlMs = 45_000, force = false) => fetchApiCached('/backends', { ttlMs, force }),
  updateBackendCatalog: (backendId, body) =>
    fetchApi(`/admin/backends/${encodeURIComponent(backendId)}/catalog`, {
      method: 'PATCH',
      body: JSON.stringify(body || {}),
    }),
  getBackendsStatusAll: () => fetchApi('/backends/status-all'),
  getBackendDetail: (id) => fetchApi(`/backends/${id}`),
  getBackendStatus: (id) => fetchApi(`/backends/${id}/status`),
  getBackendTelemetry: (id, { limit } = {}) => {
    const q = limit != null ? `?limit=${encodeURIComponent(limit)}` : '';
    return fetchApi(`/backends/${id}/telemetry${q}`);
  },
  getBackendAvailability: (id, days = 7) => fetchApi(`/backends/${id}/availability?days=${encodeURIComponent(days)}`),
  getBackendCalibrationCadence: (id, days = 30) => fetchApi(`/backends/${id}/calibration-cadence?days=${encodeURIComponent(days)}`),
  getBackendConnectivity: (id) => fetchApi(`/backends/${id}/connectivity`),
  getBackendTopology: (id) => fetchApi(`/backends/${id}/topology`),

  // Qubits
  getBackendQubits: (id) => fetchApi(`/backends/${id}/qubits`),
  getQubitDetail: (backendId, idx) => fetchApi(`/backends/${backendId}/qubits/${idx}`),
  getQubitHistory: (backendId, idx) => fetchApi(`/backends/${backendId}/qubits/${idx}/history`),

  // Calibration
  getCalibrations: () => fetchApi('/calibration'),
  getBackendCalibration: (id) => fetchApi(`/calibration/${id}`),
  getCalibrationHistory: (id) => fetchApi(`/calibration/${id}/history`),
  getCalibrationTimeline: (id, limit = 40) =>
    fetchApi(`/calibration/${id}/timeline?limit=${encodeURIComponent(limit)}`),
  getCalibrationDiff: (id, topN = 12) =>
    fetchApi(`/calibration/${id}/diff?top_n=${encodeURIComponent(topN)}`),

  // Drift
  getDriftSummaries: (metric = 't1') => fetchApi(`/drift?metric=${metric}`),
  getBackendDrift: (id, metric = 't1') => fetchApi(`/drift/${id}?metric=${metric}`),
  getQubitDrift: (id, idx, metric = 't1') => fetchApi(`/drift/${id}/qubits/${idx}?metric=${metric}`),
  getDriftAnalysis: (backendId, metric = 'T1', qubitIdx = 0, points = 10) => fetchApi(`/drift/${backendId}/qubits/${qubitIdx}?metric=${metric.toLowerCase()}&limit=${points}`),

  // Queues
  getQueues: () => fetchApi('/queues'),
  getBackendQueue: (id) => fetchApi(`/queues/${id}`),
  getQueueHistory: (id) => fetchApi(`/queues/${id}/history`),

  // Jobs
  getJobs: (backendId, status) => {
    const params = new URLSearchParams();
    if (backendId) params.append('backend_id', backendId);
    if (status) params.append('status', status);
    return fetchApi(`/jobs?${params.toString()}`);
  },
  getJobDetail: (id) => fetchApi(`/jobs/${id}`),
  getJobTimingAnalytics: (backendId) => {
    const q = backendId ? `?backend_id=${encodeURIComponent(backendId)}` : '';
    return fetchApi(`/jobs/analytics/timing${q}`);
  },
  getJobUsage: (days = 30) => fetchApi(`/jobs/analytics/usage?days=${days}`),
  getJobFailureAnalytics: (backendId) => {
    const q = backendId ? `?backend_id=${encodeURIComponent(backendId)}` : '';
    return fetchApi(`/jobs/analytics/failures${q}`);
  },

  // Health
  getHealthVector: () => fetchApi('/health/vector'),
  getHealthExplainFleet: () => fetchApi('/health/explain'),
  getHealthExplainBackend: (backendId) => fetchApi(`/health/explain/${backendId}`),
  getHealthExplainQubit: (backendId, qubitIndex) =>
    fetchApi(`/health/explain/${backendId}/qubits/${qubitIndex}`),
  compareBackends: (backendIds) =>
    fetchApi('/health/compare', {
      method: 'POST',
      body: JSON.stringify({ backend_ids: backendIds }),
    }),
  getCoherence: () => fetchApi('/health/coherence'),
  getHealthModules: () => fetchApi('/health/modules'),
  quarantineQubit: (backendId, idx, reason) => fetchApi(`/health/qubits/${backendId}/${idx}/quarantine`, { method: 'POST', body: JSON.stringify({ reason: reason || '' }) }),
  releaseQubit: (backendId, idx) => fetchApi(`/health/qubits/${backendId}/${idx}/release`, { method: 'POST' }),
  applyHealthRouter: () => fetchApi('/health/router/apply', { method: 'POST' }),

  // Environment
  getEnvironment: () => fetchApi('/environment'),
  getEnvironmentTemplate: () => fetchApi('/environment/template'),
  importEnvironment: (payload) => fetchApi('/environment/import', { method: 'POST', body: JSON.stringify(payload) }),
  exportEnvironment: () => fetchApi('/environment/export'),
  getEnvironmentIngestStatus: () => fetchApi('/environment/ingest/status'),
  getEnvironmentAdapterStatus: () => fetchApi('/environment/adapter/status'),
  scanEnvironmentInbox: () => fetchApi('/environment/inbox/scan', { method: 'POST' }),
  ingestEnvironment: (payload) => fetchApi('/environment/ingest', { method: 'POST', body: JSON.stringify(payload) }),

  getClassicalInfra: (backendId) => fetchApi(`/infra/classical/${backendId}`),
  getFleetClassicalInfra: () => fetchApi('/infra/classical'),

  getFederatedSummary: () => fetchApi('/federated/summary'),
  getFederationStatus: () => fetchApi('/federated/status'),
  getFederationIdentity: () => fetchApi('/federated/identity'),

  getDeploymentProfile: () => fetchApi('/admin/deployment/profile'),
  getRetentionPolicy: () => fetchApi('/admin/retention/policy'),
  getSchedulerStatus: () => fetchApi('/admin/scheduler-status'),

  getAnomalySummary: (metric = 't1', backendId) => {
    const params = new URLSearchParams({ metric });
    if (backendId) params.set('backend_id', backendId);
    return fetchApi(`/anomalies/summary?${params}`);
  },
  getQubitAnomalies: (backendId, qubitIndex, metric = 't1') =>
    fetchApi(`/anomalies/${backendId}/qubits/${qubitIndex}?metric=${encodeURIComponent(metric)}`),

  getReplayTimeline: (backendId, limit = 80) =>
    fetchApi(`/replay/${backendId}/timeline?limit=${limit}`),
  getReplayFrame: (backendId, index) => fetchApi(`/replay/${backendId}/frame/${index}`),

  getNoveltyAudit: () => fetchApi('/research/novelty-audit'),
  askEvidenceAssistant: (question) =>
    fetchApi('/research/ask', { method: 'POST', body: JSON.stringify({ question }) }),

  getOperationsCentre: () => fetchApi('/operations/centre'),
  getPlatformHealth: () => fetchApi('/operations/platform-health'),
  getOpsTimeline: (limit = 40, { force = false } = {}) =>
    fetchApiCached(`/operations/timeline?limit=${Math.min(200, Math.max(1, limit))}`, { ttlMs: 20_000, force }),
  getIncident: (id) => fetchApi(`/incidents/${encodeURIComponent(id)}`),
  getIncidents: (status, { limit = 200, offset = 0 } = {}) => {
    const params = new URLSearchParams({
      limit: String(Math.max(1, Math.min(limit, 200))),
      offset: String(Math.max(0, offset)),
    });
    if (status) params.append('status', status);
    return fetchApi(`/incidents?${params.toString()}`);
  },
  syncIncidents: () => fetchApi('/incidents/sync', { method: 'POST' }),
  acknowledgeIncident: (id, body) => fetchApi(`/incidents/${id}/acknowledge`, { method: 'POST', body: JSON.stringify(body || {}) }),
  investigateIncident: (id) => fetchApi(`/incidents/${id}/investigate`, { method: 'POST' }),
  assignIncident: (id, owner) =>
    fetchApi(`/incidents/${id}/assign`, { method: 'POST', body: JSON.stringify({ owner }) }),
  resolveIncident: (id, notes) => fetchApi(`/incidents/${id}/resolve`, { method: 'POST', body: JSON.stringify({ resolution_notes: notes || '' }) }),
  addIncidentComment: (id, text) =>
    fetchApi(`/incidents/${id}/comments`, { method: 'POST', body: JSON.stringify({ text }) }),

  // Alerts
  getAlerts: (status, severity, { limit = 500, offset = 0 } = {}) => {
    const params = new URLSearchParams({
      limit: String(Math.min(Math.max(1, limit), 500)),
      offset: String(Math.max(0, offset)),
    });
    if (status) params.append('status', status);
    if (severity) params.append('severity', severity);
    return fetchApi(`/alerts?${params.toString()}`);
  },
  getAlertsSummary: () => fetchApi('/alerts/summary'),
  getFleetSummary: () => fetchApi('/fleet/summary'),
  getServiceLevels: (days = 7) => fetchApi(`/fleet/service-levels?days=${days}`),
  getAlert: (id) => fetchApi(`/alerts/${encodeURIComponent(id)}`),
  addAlertComment: (id, text) =>
    fetchApi(`/alerts/${encodeURIComponent(id)}/comments`, { method: 'POST', body: JSON.stringify({ text }) }),
  acknowledgeAlert: (id, body = {}) => fetchApi(`/alerts/${id}/acknowledge`, {
    method: 'POST',
    body: JSON.stringify(typeof body === 'string' ? { acknowledged_by: body } : body),
  }),
  resolveAlert: (id, notes = '') => fetchApi(`/alerts/${id}/resolve`, {
    method: 'POST',
    body: JSON.stringify({ resolution_notes: notes || '' }),
  }),

  // Reports
  exportReport: (reportType, format, params = {}) => {
    const q = new URLSearchParams({ report_type: reportType, format });
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') q.set(k, String(v));
    });
    return `${BASE_URL}/reports/export?${q.toString()}`;
  },
  exportReportJson: (reportType, backendId) => {
    const q = new URLSearchParams({ report_type: reportType, format: 'json' });
    if (backendId) q.set('backend_id', backendId);
    return fetchApi(`/reports/export?${q.toString()}`);
  },
  reportsBatch: (ttlMs = 45_000, force = false) => fetchApiCached('/reports/batch', { ttlMs, force }),
  exportBundle: () => fetchApi('/reports/bundle'),
  importBundle: (payload) => fetchApi('/reports/import', { method: 'POST', body: JSON.stringify(payload) }),

  createEvidenceSnapshot: (body) => fetchApi('/evidence/snapshots', { method: 'POST', body: JSON.stringify(body) }),
  listEvidenceSnapshots: () => fetchApi('/evidence/snapshots'),
  downloadEvidenceSnapshot: (id) => `${BASE_URL}/evidence/snapshots/${id}/download`,
  async downloadEvidenceSnapshotBlob(id) {
    const res = await fetch(`${BASE_URL}/evidence/snapshots/${id}/download`, {
      headers: { ...sessionAuthHeaders() },
    });
    if (!res.ok) {
      throw new Error(`Download failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${id}.zip`;
    a.click();
    URL.revokeObjectURL(url);
  },

  getQueueAnalytics: () => fetchApi('/queues/analytics/summary'),
  getQueueSubmitHeatmap: (backendId, days = 14) => {
    const params = new URLSearchParams({ days: String(days) });
    if (backendId) params.set('backend_id', backendId);
    return fetchApi(`/queues/analytics/submit-heatmap?${params.toString()}`);
  },

  getMetricRegistry: () => fetchApi('/metrics/registry'),
  getMetricCapabilities: () => fetchApi('/metrics/capabilities'),
  getMetricCoverage: () => fetchApi('/metrics/coverage'),
  getMetricFieldAudit: () => fetchApi('/metrics/field-audit'),
  postPlacementAdvisor: (body) => fetchApi('/advisor/placement', { method: 'POST', body: JSON.stringify(body) }),
  getBackendMetricCoverage: (id) => fetchApi(`/metrics/coverage/${id}`),
  async downloadMetricCoverageCsv() {
    const res = await fetch(`${BASE_URL}/metrics/coverage/export?format=csv`, {
      headers: sessionAuthHeaders(),
    });
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'metrics-coverage.csv';
    a.click();
    URL.revokeObjectURL(url);
  },
};
