/** Optional module, hidden until switched on in Settings → Workspace. Per browser. */
const KEY = 'qt.module.reservations';

export function reservationsOn() {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

export function setReservationsOn(on) {
  try {
    if (on) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch { /* storage blocked: the module stays off */ }
}
