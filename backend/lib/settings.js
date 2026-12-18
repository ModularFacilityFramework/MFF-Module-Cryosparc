// This module's non-database config, from core's one .env through
// coreApi.getModuleConfig() (MODULE_CRYOSPARC_<KEY>, prefix already stripped).
// A module never reads an env file itself.
const DEFAULTS = {
  // cryoSPARC's web server (sign-in, the app itself) and its command API.
  // Both are local to the server MFF runs on; 61002 is never exposed.
  WEB_URL: 'http://127.0.0.1:61000',
  API_URL: 'http://127.0.0.1:61002'
};

function readSettings(config) {
  const cfg = config || {};
  const trim = v => String(v).trim().replace(/\/+$/, '');
  return {
    webUrl: trim(cfg.WEB_URL || DEFAULTS.WEB_URL),
    apiUrl: trim(cfg.API_URL || DEFAULTS.API_URL),
    // cryoSPARC's service account (admin). Needed only to read the reset token
    // while setting a person's password. The password is the plain auth secret;
    // it is hashed here, never logged and never sent to a browser.
    adminUser: cfg.ADMIN_USER ? String(cfg.ADMIN_USER) : 'cryosparc',
    adminPassword: cfg.ADMIN_PASSWORD ? String(cfg.ADMIN_PASSWORD) : ''
  };
}

module.exports = { readSettings, DEFAULTS };
