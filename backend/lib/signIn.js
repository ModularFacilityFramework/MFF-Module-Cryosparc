// Signs a person in to cryoSPARC with a password only MFF knows.
//
// Per person the module keeps one random cryoSPARC password in core's
// encrypted store (coreApi.secrets, key `pw.<userId>`), together with the
// e-mail it was set for. It is never shown, logged or sent to a browser. To
// open cryoSPARC: find the person's cryoSPARC account (CryoEM's mapping),
// make sure the stored password is the one set on that account (set with
// cryoSPARC's own command, see passwordSetter.js), sign in on cryoSPARC's web server, and hand the `cryosparc.session` cookie back.
const crypto = require('crypto');
const { CryosparcError } = require('./errors');

const SESSION_CACHE_MS = 6 * 60 * 60 * 1000; // cryoSPARC's own cookie lives 30 days
const CHECK_EVERY_MS = 30 * 1000; // how often a live session is asked "still signed in?"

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
      cached.checkedAt = now();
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
    cache.set(user.id, { cookie: result.cookie, email, at: now(), checkedAt: now() });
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

  // A new cryoSPARC session from the stored password alone: no MFF token is
  // needed, so it works for requests that come through the apps address (which
  // carry none). cryoSPARC's session was lost or ended inside cryoSPARC.
  async function refresh(userId) {
    const stored = await readStored(userId);
    if (!stored) return null;
    let result;
    try {
      result = await client.signIn(stored.email, stored.password);
    } catch (err) {
      if (!(err instanceof CryosparcError && err.code === 'bad_password')) throw err;
      const again = await renew(userId, stored.email);
      result = await client.signIn(again.email, again.password);
    }
    cache.set(userId, { cookie: result.cookie, email: stored.email, at: now(), checkedAt: now() });
    await record(userId, stored.email, 'sign_in');
    return result.cookie;
  }

  // The cookie to send to cryoSPARC for this person right now. A live session
  // is asked "still signed in?" at most every 30 s; if cryoSPARC says no (the
  // session was lost or ended there), or the cache time ran out, sign in again
  // from the stored password.
  async function cookieFor(userId) {
    const cached = cache.get(userId);
    if (cached && now() - cached.at < SESSION_CACHE_MS) {
      if (now() - cached.checkedAt < CHECK_EVERY_MS) return cached.cookie;
      if (await client.isValid(cached.cookie)) { cached.checkedAt = now(); return cached.cookie; }
      cache.delete(userId);
    }
    const running = pending.get(userId);
    if (running) {
      const r = await running;
      return r && r.ok ? r.cookie : null;
    }
    const p = refresh(userId).then(cookie => (cookie ? { ok: true, cookie } : null)).finally(() => pending.delete(userId));
    pending.set(userId, p);
    const r = await p;
    return r ? r.cookie : null;
  }

  // The session is known to be gone (the person logged out inside cryoSPARC):
  // the next request signs in again.
  function invalidate(userId) { cache.delete(userId); }

  // The person signed out of MFF: end their cryoSPARC session too.
  async function closeSession(userId) {
    const cached = cache.get(userId);
    cache.delete(userId);
    if (cached) await client.signOut(cached.cookie);
  }

  return { openSession, closeSession, cookieFor, invalidate };
}

module.exports = { createSignIn };
