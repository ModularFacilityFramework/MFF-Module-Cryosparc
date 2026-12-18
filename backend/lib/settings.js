// This module's non-database config, from core's one .env through
// coreApi.getModuleConfig() (MODULE_CRYOSPARC_<KEY>, prefix already stripped).
// A module never reads an env file itself.
const DEFAULTS = {
  // cryoSPARC's web server (sign-in, the app itself), local to the server MFF
  // runs on. It is also how the module finds cryoSPARC's install folder.
  WEB_URL: 'http://127.0.0.1:61000'
};

function readSettings(config) {
  const cfg = config || {};
  const trim = v => String(v).trim().replace(/\/+$/, '');
  return { webUrl: trim(cfg.WEB_URL || DEFAULTS.WEB_URL) };
}

module.exports = { readSettings, DEFAULTS };
