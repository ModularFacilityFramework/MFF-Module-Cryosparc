// Which cryoSPARC account belongs to an MFF person: the same answer CryoEM
// already uses (same user name, else e-mail, then its hand fixes). This module
// keeps no second copy; it asks `cryoem` through core (coreApi.callModule).
// CryoEM accepts the call only when it is delegated from this module.
const { CryosparcError } = require('./errors');

const CRYOEM_ROUTE = '/external/cryosparc-account';

function createAccountFinder(coreApi) {
  // Returns { email, name, login } or null (the person has no account).
  // Throws a CryosparcError that says which fault it was: CryoEM not installed,
  // CryoEM refusing, or CryoEM / cryoSPARC down (only that one is "try again").
  return async function findAccount(user, token) {
    const res = await coreApi.callModule(token, 'cryoem', 'GET', CRYOEM_ROUTE);
    if (!res.ok) {
      const detail = `cryoem answered ${res.status}: ${res.error}`;
      if (res.notInstalled) throw new CryosparcError('cryoem_missing', detail);
      const temporary = !res.status || res.status === 502 || res.status === 503 || res.status === 504;
      throw new CryosparcError(temporary ? 'cryoem_unreadable' : 'cryoem_refused', detail, { status: res.status });
    }
    const d = res.data;
    if (!d || d.found !== true || !d.cryosparcEmail) return null;
    return { email: String(d.cryosparcEmail), name: d.cryosparcName || '', login: d.cryosparcLogin || '' };
  };
}

module.exports = { createAccountFinder, CRYOEM_ROUTE };
