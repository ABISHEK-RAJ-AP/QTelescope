/** Features that are built but stay hidden until switched on (Settings → Workspace). Per browser. */
const KEY = 'qt.preview.governance';

export function governancePreviewOn() {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

export function setGovernancePreview(on) {
  try {
    if (on) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch { /* storage blocked: the feature stays off */ }
}
