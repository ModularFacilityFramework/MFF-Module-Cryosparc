// The only code that talks to cryoSPARC's web server (v5.1.2, on this server's
// loopback address, port 61000 by default):
//   POST /api/auth/login -> `cryosparc.session` cookie;
//   GET /api/auth/user (is the session still signed in); POST /api/auth/logout.
// A person's password is NOT set here: it is set with cryoSPARC's own command
// (see passwordSetter.js), which needs no admin password.
// cryoSPARC itself is never changed. Passwords are never logged and never put
// in a URL.
const crypto = require('crypto');
const { CryosparcError } = require('./errors');

const SESSION_COOKIE = 'cryosparc.session';
const TIMEOUT_MS = 15000;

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
      throw new CryosparcError('unavailable', `cryoSPARC web server did not answer: ${err.code || err.name}`);
    }
  }

  // Signs one person in on the web server: POST /api/auth/login with the
  // SHA-256 hex of the password (what cryoSPARC's own page sends).
  async function signIn(email, password) {
    const res = await call(`${settings.localUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: sha256Hex(password) })
    });
    if (res.status === 401) {
      let message = '';
      try { message = (await res.json()).message || ''; } catch (e) { /* no body */ }
      throw new CryosparcError(/not found/i.test(message) ? 'no_user' : 'bad_password', 'cryoSPARC refused the sign-in', { email });
    }
    if (!res.ok) throw new CryosparcError('unavailable', `cryoSPARC sign-in answered ${res.status}`);
    const cookie = sessionCookieFrom(res);
    if (!cookie) throw new CryosparcError('no_cookie', 'cryoSPARC sent no session cookie', { email });
    let user = null;
    try { user = (await res.json()).user || null; } catch (e) { /* no body */ }
    return { cookie, user };
  }

  async function signOut(cookie) {
    try {
      await call(`${settings.localUrl}/api/auth/logout`, {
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
      const res = await call(`${settings.localUrl}/api/auth/user`, {
        headers: { Cookie: `${cookie.name}=${cookie.value}` }
      });
      return res.status !== 401;
    } catch (e) { return true; }
  }

  return { signIn, signOut, isValid };
}

module.exports = { createClient, CryosparcError, sha256Hex, sessionCookieFrom, SESSION_COOKIE };
