// The module's own route. MFF serves nothing of cryoSPARC: the web server
// forwards it, at the root of MFF's own address, and the page shows it in a
// frame. This route only signs the person in.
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

module.exports = function buildRouter(coreApi, { signIn }) {
  const router = express.Router();
  // Access is core's, set on its Access page (module.manifest.json "pages").
  const app = coreApi.requirePage('app');

  // POST /api/cryosparc/open: makes sure the person has their MFF-held cryoSPARC
  // password, signs them in, and answers with cryoSPARC's session cookie for the
  // browser (a same-origin call, so the browser keeps it for this host). The page
  // then loads cryoSPARC in its frame, which is on the same host.
  // -> { ok: true }; no account is 403 with its plain message; a fault is its
  // plain message with 503 (passes by itself) or 409 (needs fixing).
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
    return res.json({ ok: true });
  });

  return router;
};

module.exports.sessionCookieLine = sessionCookieLine;
