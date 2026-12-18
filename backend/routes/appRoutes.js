// The module's own routes. The cryoSPARC page itself is served by core's shared
// embedded-app part (see ../index.js); this file only answers the question the
// page asks first: does this person have a cryoSPARC account?
const express = require('express');
const fail = require('../utils/fail');

module.exports = function buildRouter(coreApi, { findAccount }) {
  const router = express.Router();
  // Access is core's, set on its Access page (module.manifest.json "pages").
  const app = coreApi.requirePage('app');

  // GET /api/cryosparc/status -> { hasAccount: boolean, name }
  router.get('/status', coreApi.authenticateToken, app, async (req, res) => {
    try {
      const account = await findAccount(req.user, req.headers.authorization);
      res.json({ hasAccount: !!account, name: account ? account.name : '' });
    } catch (err) {
      fail(res, 'Failed to look up the cryoSPARC account', err);
    }
  });

  return router;
};
