// The module's own routes. The cryoSPARC page itself is served by core's shared
// embedded-app part (see ../index.js); this file only answers the question the
// page asks first: does this person have a cryoSPARC account?
const express = require('express');
const { explain } = require('../lib/errors');

module.exports = function buildRouter(coreApi, { findAccount }) {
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
      console.error('[cryosparc] account lookup failed:', err.code || 'unexpected', err.message);
      const { status, message } = explain(err);
      res.status(status).json({ error: message });
    }
  });

  return router;
};
