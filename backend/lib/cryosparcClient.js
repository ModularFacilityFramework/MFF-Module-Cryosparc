// The only code that talks to cryoSPARC (v5.1.2). Two servers, both local:
//   web  (WEB_URL, :61000): POST /api/auth/login -> `cryosparc.session` cookie;
//        GET /api/auth/user (is the session still signed in); POST /api/auth/logout.
//   API  (API_URL, :61002): REST. There is no admin "set password" route, so a
//        person's password is set with the reset flow (request_reset_password,
//        read the token as the service account, reset_password).
// cryoSPARC itself is never changed. Passwords and tokens are never logged and
// never put in a URL (the reset token is the one value cryoSPARC itself takes
// in a query string; it is single use and is not logged by this module).
const crypto = require('crypto');

const SESSION_COOKIE = 'cryosparc.session';
const TIMEOUT_MS = 15000;

class CryosparcError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'CryosparcError';
    this.code = code; // 'bad_password' | 'no_user' | 'unavailable' | 'refused'
  }
}

const sha256Hex = text => crypto.createHash('sha256').update(String(text)).digest('hex');

// Reads the session cookie out of a fetch Response.
function sessionCookieFrom(res) {
  const list = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : [res.headers.get('set-cookie')].filter(Boolean);
  for (const line of list) {
    const first = String(line).split(';')[0];
    const eq = first.indexOf('=');
    if (eq > 0 && first.slice(0, eq).trim() === SESSION_COOKIE) {
      const m = /max-age=(\d+)/i.exec(line);
      return { name: SESSION_COOKIE, value: first.slice(eq + 1).trim(), maxAgeSeconds: m ? Number(m[1]) : null };
    }
  }
  return null;
}

function createClient(settings, fetchImpl = fetch) {
  async function call(url, init) {
    try {
      return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'manual' });
    } catch (err) {
      throw new CryosparcError('unavailable', 'cryoSPARC did not answer');
    }
  }

  // Signs one person in on the web server: POST /api/auth/login with the
  // SHA-256 hex of the password (what cryoSPARC's own page sends).
  async function signIn(email, password) {
    const res = await call(`${settings.webUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: sha256Hex(password) })
    });
    if (res.status === 401) {
      let message = '';
      try { message = (await res.json()).message || ''; } catch (e) { /* no body */ }
      throw new CryosparcError(/not found/i.test(message) ? 'no_user' : 'bad_password', 'cryoSPARC refused the sign-in');
    }
    if (!res.ok) throw new CryosparcError('unavailable', `cryoSPARC sign-in answered ${res.status}`);
    const cookie = sessionCookieFrom(res);
    if (!cookie) throw new CryosparcError('unavailable', 'cryoSPARC sent no session cookie');
    let user = null;
    try { user = (await res.json()).user || null; } catch (e) { /* no body */ }
    return { cookie, user };
  }

  async function signOut(cookie) {
    try {
      await call(`${settings.webUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Cookie: `${cookie.name}=${cookie.value}`, 'Content-Type': 'application/json' },
        body: '{}'
      });
    } catch (e) { /* the session ends by itself */ }
  }

  // Is this still a signed-in session? GET /api/auth/user changes nothing:
  // 200 when signed in, 401 when not. Any other answer (cryoSPARC down) is
  // "unknown" and counts as still valid, so a hiccup never forces a new sign-in.
  async function isValid(cookie) {
    try {
      const res = await call(`${settings.webUrl}/api/auth/user`, {
        headers: { Cookie: `${cookie.name}=${cookie.value}` }
      });
      return res.status !== 401;
    } catch (e) { return true; }
  }

  async function adminToken() {
    if (!settings.adminPassword) {
      throw new CryosparcError('refused', 'The cryoSPARC service account is not configured');
    }
    const res = await call(`${settings.apiUrl}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ username: settings.adminUser, password: sha256Hex(settings.adminPassword) }).toString()
    });
    if (!res.ok) throw new CryosparcError('refused', 'cryoSPARC refused the service account');
    return (await res.json()).access_token;
  }

  // Sets the person's password (plain text, chosen by the caller) through the
  // reset flow. Does not revoke the person's API tokens.
  async function setPassword(email, password) {
    const token = await adminToken();
    const who = encodeURIComponent(email);
    let res = await call(`${settings.apiUrl}/users/${who}:request_reset_password`, { method: 'POST' });
    if (!res.ok) throw new CryosparcError(res.status === 404 ? 'no_user' : 'unavailable', 'cryoSPARC refused the reset request');
    res = await call(`${settings.apiUrl}/users/${who}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new CryosparcError('unavailable', 'cryoSPARC would not show the user');
    const resetToken = (await res.json()).reset_token;
    if (!resetToken) throw new CryosparcError('unavailable', 'cryoSPARC gave no reset token');
    res = await call(`${settings.apiUrl}/users/${who}:reset_password?token=${encodeURIComponent(resetToken)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: sha256Hex(password) })
    });
    if (!res.ok) throw new CryosparcError('refused', 'cryoSPARC refused the new password');
  }

  return { signIn, signOut, setPassword, isValid };
}

module.exports = { createClient, CryosparcError, sha256Hex, sessionCookieFrom, SESSION_COOKIE };
