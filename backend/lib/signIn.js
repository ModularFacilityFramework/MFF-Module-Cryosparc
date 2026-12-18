// Signs a person in to cryoSPARC with a password only MFF knows.
//
// Per person the module keeps one random cryoSPARC password in core's
// encrypted store (coreApi.secrets, key `pw.<userId>`), together with the
// e-mail it was set for. It is never shown, logged or sent to a browser. To
// open cryoSPARC: find the person's cryoSPARC account (by their MFF user name, in cryoSPARC's own list), make
// sure the stored password is the one set on that account (set with cryoSPARC's
// own command, see passwordSetter.js), sign in on cryoSPARC's web server and
// hand the `cryosparc.session` cookie back (the route gives it to the browser).
const crypto = require('crypto');
const { CryosparcError } = require('./errors');

const SESSION_CACHE_MS = 6 * 60 * 60 * 1000; // cryoSPARC's own cookie lives 30 days

const newPassword = () => crypto.randomBytes(32).toString('base64url');

function createSignIn({ client, setPassword, secrets, findAccount, record = async () => {}, now = Date.now }) {
  const cache = new Map(); // userId -> { cookie, email, at }
  const pending = new Map(); // userId -> Promise: one sign-in at a time per person

  const key = userId => `pw.${userId}`;

  async function readStored(userId) {
    if (!secrets || typeof secrets.get !== 'function') throw new CryosparcError('no_store', 'coreApi.secrets is missing');
    const raw = await secrets.get(key(userId));
    if (!raw) return null;
    try {
      const v = JSON.parse(raw);
      return v && v.email && v.password ? v : null;
    } catch (e) { return null; }
  }

  async function renew(userId, email) {
    // Nothing is changed on cryoSPARC unless the new password can be kept.
    if (!secrets || typeof secrets.set !== 'function') throw new CryosparcError('no_store', 'coreApi.secrets is missing');
    const password = newPassword();
    await setPassword(email, password);
    if (await secrets.set(key(userId), JSON.stringify({ email, password })) !== true) {
      throw new CryosparcError('no_store', 'coreApi.secrets.set did not save');
    }
    await record(userId, email, 'password_set');
    return { email, password };
  }

  async function run(user, token) {
    const account = await findAccount(user, token);
    if (!account || !account.email) return { ok: false, reason: 'no_account' };
    const email = account.email;

    // A cached session is used only if cryoSPARC still says it is signed in.
    const cached = cache.get(user.id);
    if (cached && cached.email === email && now() - cached.at < SESSION_CACHE_MS && await client.isValid(cached.cookie)) {
      return { ok: true, cookie: cached.cookie, account };
    }

    let stored = await readStored(user.id);
    let fresh = false;
    if (!stored || stored.email !== email) { stored = await renew(user.id, email); fresh = true; }

    let result;
    try {
      result = await client.signIn(email, stored.password);
    } catch (err) {
      // The password on cryoSPARC changed behind our back (or never got set):
      // set a new one once and try again.
      if (err instanceof CryosparcError && err.code === 'bad_password' && !fresh) {
        stored = await renew(user.id, email);
        result = await client.signIn(email, stored.password);
      } else {
        throw err;
      }
    }
    cache.set(user.id, { cookie: result.cookie, email, at: now() });
    await record(user.id, email, 'sign_in');
    return { ok: true, cookie: result.cookie, account };
  }

  function openSession(user, token) {
    const running = pending.get(user.id);
    if (running) return running;
    const p = run(user, token).finally(() => pending.delete(user.id));
    pending.set(user.id, p);
    return p;
  }

  // The person signed out of MFF: end their cryoSPARC session too.
  async function closeSession(userId) {
    const cached = cache.get(userId);
    cache.delete(userId);
    if (cached) await client.signOut(cached.cookie);
  }

  return { openSession, closeSession };
}

module.exports = { createSignIn };
