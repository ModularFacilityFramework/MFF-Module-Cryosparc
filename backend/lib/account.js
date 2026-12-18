// Which cryoSPARC account belongs to an MFF person: the same answer CryoEM
// already uses (its user-name mapping with its fixes). This module keeps no
// second copy; it asks `cryoem` through core (coreApi.callModule).
const CRYOEM_ROUTE = '/external/cryosparc-account';

function createAccountFinder(coreApi) {
  // Returns { email, name } or null (no account / no answer).
  return async function findAccount(user, token) {
    const res = await coreApi.callModule(token, 'cryoem', 'GET', CRYOEM_ROUTE);
    if (!res.ok || !res.data) return null;
    const d = res.data;
    const email = d.cryosparcEmail || d.email;
    if (!email) return null;
    return { email: String(email), name: d.cryosparcName || d.name || '' };
  };
}

module.exports = { createAccountFinder, CRYOEM_ROUTE };
