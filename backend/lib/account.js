// Which cryoSPARC account belongs to an MFF person: found in cryoSPARC itself.
// cryoSPARC account names are Linux user names, so the person's MFF user name
// (core's user record) is looked up in `cryosparcm user list` (cryoSPARC's own
// command, run as the account that runs cryoSPARC). Nothing else is asked: no
// other module is involved.
const { CryosparcError } = require('./errors');

const LIST_CACHE_MS = 5 * 60 * 1000; // the list rarely changes
const RELOAD_MISS_MS = 15 * 1000;   // a name not in a list older than this: read it again

// The table `cryosparcm user list` prints (Username, Email, Admin, ID), read
// from its rows. -> [{ name, email }]
function parseUserList(text) {
  const accounts = [];
  for (const line of String(text).split('\n')) {
    if (!line.startsWith('\u2502')) continue; // a data row begins with the box bar
    const cells = line.split('\u2502').slice(1, -1).map(c => c.trim());
    if (cells.length >= 4 && cells[0] && cells[0] !== 'Username') accounts.push({ name: cells[0], email: cells[1] });
  }
  return accounts;
}

function createAccountFinder(cryosparcm, { now = Date.now } = {}) {
  let cached = null; // { at, accounts }

  async function list(force) {
    if (cached && !force && now() - cached.at < LIST_CACHE_MS) return cached;
    // Wide columns, so no e-mail address is cut or wrapped.
    const result = await cryosparcm(['user', 'list'], '', { COLUMNS: '1000' });
    const accounts = result.code === 0 ? parseUserList(result.stdout) : [];
    if (!accounts.length) {
      const last = `${result.stderr}\n${result.stdout}`.split('\n').map(s => s.trim()).filter(Boolean).slice(-3).join(' | ');
      throw new CryosparcError('list_failed', `cryosparcm user list gave no accounts (exit ${result.code}): ${last}`);
    }
    cached = { at: now(), accounts };
    return cached;
  }

  const find = (accounts, login) => accounts.find(a => a.name.toLowerCase() === login.toLowerCase() && a.email);

  // Returns { email, name, login } or null (the person has no account, or no
  // Linux user name). Throws a CryosparcError for a real fault.
  return async function findAccount(user) {
    const login = String((user && user.username) || '').trim();
    if (!login) return null;
    let entry = await list(false);
    let hit = find(entry.accounts, login);
    if (!hit && now() - entry.at > RELOAD_MISS_MS) { // a new account may exist since
      entry = await list(true);
      hit = find(entry.accounts, login);
    }
    return hit ? { email: hit.email, name: login, login: hit.name } : null;
  };
}

module.exports = { createAccountFinder, parseUserList };
