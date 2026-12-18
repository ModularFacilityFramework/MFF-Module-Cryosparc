// Which cryoSPARC account belongs to an MFF person: the same answer CryoEM
// already uses (same user name, else e-mail, then its hand fixes). This module
// keeps no second copy; it asks `cryoem` through core (coreApi.callModule).
// CryoEM accepts the call only when it is delegated from this module.
const CRYOEM_ROUTE = '/external/cryosparc-account';

function createAccountFinder(coreApi) {
  // Returns { email, name, login } or null (the person has no account).
  // Throws when CryoEM or cryoSPARC cannot be reached, so the caller can say
  // "try again" instead of "no account".
  return async function findAccount(user, token) {
    const res = await coreApi.callModule(token, 'cryoem', 'GET', CRYOEM_ROUTE);
    if (!res.ok) throw new Error(`cryoem answered ${res.status}: ${res.error}`);
    const d = res.data;
    if (!d || d.found !== true || !d.cryosparcEmail) return null;
    return { email: String(d.cryosparcEmail), name: d.cryosparcName || '', login: d.cryosparcLogin || '' };
  };
}

module.exports = { createAccountFinder, CRYOEM_ROUTE };
