// Module entry point. mff-core's auto-loader requires this file and calls
// register(coreApi) once at startup - see docs/MFF-Core_module-core-api.md.
// This file is the ONLY place this module talks to core.
const express = require('express');
const manifest = require('../module.manifest.json');
const { createPool } = require('./config/database');
const buildRoutes = require('./routes/appRoutes');
const buildDailyReport = require('./dailyReport');
const { readSettings } = require('./lib/settings');
const { createClient } = require('./lib/cryosparcClient');
const { createAccountFinder } = require('./lib/account');
const { createSignIn } = require('./lib/signIn');
const { createPasswordSetter } = require('./lib/passwordSetter');
const { createCryosparcm } = require('./lib/cryosparcm');
const { createRecorder } = require('./lib/record');

module.exports = function register(coreApi) {
  const moduleApi = { ...coreApi, pool: createPool(coreApi.getModuleConfig()) };
  const settings = readSettings(coreApi.getModuleConfig());
  const client = createClient(settings);
  const cryosparcm = createCryosparcm(settings);
  const findAccount = createAccountFinder(cryosparcm);
  const setPassword = createPasswordSetter(cryosparcm);
  const signIn = createSignIn({ client, setPassword, secrets: coreApi.secrets, findAccount, record: createRecorder(moduleApi.pool) });

  // When the person's MFF sign-in ends, so does their cryoSPARC session.
  if (typeof coreApi.onUserSignOut === 'function') {
    coreApi.onUserSignOut(async ({ userId }) => { await signIn.closeSession(userId); });
  }

  const router = express.Router();
  router.use(buildRoutes(moduleApi, { signIn }));
  if (typeof coreApi.registerDailyReport === 'function') coreApi.registerDailyReport(buildDailyReport(moduleApi, coreApi), { area: 'computing' });
  return {
    router,
    moduleId: manifest.id,
    label: manifest.label,
    version: manifest.version
  };
};
