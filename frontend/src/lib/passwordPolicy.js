// Mirrors app/core/password_policy.py. The server is the authority; this gives instant feedback.
export const PASSWORD_MIN = 8;
const COMMON = new Set([
  'password', 'password1', 'password123', 'passw0rd', '12345678', '123456789', '1234567890',
  'qwertyui', 'qwerty123', 'qwertyuiop', 'iloveyou', 'admin123', 'administrator', 'letmein1',
  'welcome1', 'welcome123', 'changeme', 'changeme1', 'quantum2026', 'quantum123', 'qtelescope',
  'abcd1234', '11111111', '00000000', 'abc12345',
]);

/** @returns {string|null} reason the password is not acceptable, or null */
export function passwordProblem(password, username = '') {
  const pw = password || '';
  if (pw.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (pw.length > 256) return 'Password is too long (256 characters maximum).';
  const low = pw.toLowerCase();
  if (COMMON.has(low)) return 'That password is too common. Choose something less guessable.';
  if (username && username.length >= 3 && low === username.toLowerCase()) return 'Password must not be the same as the username.';
  if (new Set(pw).size < 4) return 'Password uses too few distinct characters.';
  return null;
}
