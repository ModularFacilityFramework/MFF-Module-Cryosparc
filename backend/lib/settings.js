// This module's non-database config, from core's one .env through
// coreApi.getModuleConfig() (MODULE_CRYOSPARC_<KEY>, prefix already stripped).
// A module never reads an env file itself.
const DEFAULTS = {
  // The address cryoSPARC serves itself at. MFF serves nothing of cryoSPARC: the
  // person's browser is sent there. Only the scheme and the PORT are used: the
  // browser always goes to the host it is already on (cookies belong to the
  // host), and MFF's server talks to cryoSPARC on its own loopback address,
  // where it also finds cryoSPARC's install folder.
  WEB_URL: 'http://127.0.0.1:61000'
};

function readSettings(config) {
  const cfg = config || {};
  const raw = String(cfg.WEB_URL || DEFAULTS.WEB_URL).trim().replace(/\/+$/, '');
  let url;
  try { url = new URL(raw); } catch (e) { url = new URL(DEFAULTS.WEB_URL); }
  const protocol = url.protocol === 'https:' ? 'https:' : 'http:';
  const port = Number(url.port) || (protocol === 'https:' ? 443 : 80);
  return {
    webUrl: `${protocol}//${url.host}`,
    protocol,
    port,
    // MFF's server signs in here: the same cryoSPARC, on this server's loopback.
    localUrl: `${protocol}//127.0.0.1:${port}`
  };
}

module.exports = { readSettings, DEFAULTS };
