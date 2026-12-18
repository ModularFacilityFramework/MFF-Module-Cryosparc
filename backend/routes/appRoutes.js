// The module's own routes. MFF serves nothing of cryoSPARC: cryoSPARC serves
// itself on its own port, and the person's browser is sent there. These routes
// only say whether the person has an account and sign them in.
const express = require('express');
const { explain, NO_ACCOUNT } = require('../lib/errors');
const { SESSION_COOKIE } = require('../lib/cryosparcClient');

// The Set-Cookie line that gives the browser cryoSPARC's session: host-only
// (no Domain), Path=/, HttpOnly, SameSite=Lax, NOT Secure (cryoSPARC is plain
// HTTP). The value is cryoSPARC's own, already encoded, so it is sent as it is.
function sessionCookieLine(cookie) {
  const maxAge = Number.isFinite(cookie.maxAgeSeconds) && cookie.maxAgeSeconds > 0 ? `; Max-Age=${cookie.maxAgeSeconds}` : '';
  return `${SESSION_COOKIE}=${cookie.value}; Path=/; HttpOnly; SameSite=Lax${maxAge}`;
}

function fault(res, what, err) {
  console.error(`[cryosparc] ${what}:`, err.code || 'unexpected', err.message);
  const { status, message } = explain(err);
  res.status(status).json({ error: message });
}

module.exports = function buildRouter(coreApi, { findAccount, signIn, settings }) {
  const router = express.Router();
  // Access is core's, set on its Access page (module.manifest.json "pages").
  const app = coreApi.requirePage('app');

  // GET /api/cryosparc/status -> { hasAccount: boolean, name }
  // On a fault: { error: <plain words> } with 503 (passes by itself) or 409 (needs fixing).
  router.get('/status', coreApi.authenticateToken, app, async (req, res) => {
    try {
      const account = await findAccount(req.user, req.headers.authorization);
      res.json({ hasAccount: !!account, name: account ? account.name : '' });
    } catch (err) {
      fault(res, 'account lookup failed', err);
    }
  });

  // POST /api/cryosparc/open: makes sure the person has their MFF-held cryoSPARC
  // password, signs them in, and answers with cryoSPARC's session cookie for the
  // browser (a same-origin call, so the browser keeps it for this host; cookies
  // belong to the host, not the port, so cryoSPARC on its own port receives it).
  // The page then sends the browser to cryoSPARC, in the same tab.
  // -> { protocol, port }; no account is 403 with its plain message.
  router.post('/open', coreApi.authenticateToken, app, async (req, res) => {
    let out;
    try {
      out = await signIn.openSession(req.user, req.headers.authorization);
    } catch (err) {
      return fault(res, 'sign-in failed', err);
    }
    if (!out.ok) return res.status(403).json({ error: NO_ACCOUNT });
    res.set('Cache-Control', 'no-store');
    res.append('Set-Cookie', sessionCookieLine(out.cookie));
    return res.json({ protocol: settings.protocol, port: settings.port });
  });

  return router;
};

module.exports.sessionCookieLine = sessionCookieLine;
