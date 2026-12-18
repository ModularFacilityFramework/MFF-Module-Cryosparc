const test = require('node:test');
const assert = require('node:assert/strict');
const { createSignIn } = require('../lib/signIn');
const { CryosparcError } = require('../lib/cryosparcClient');

function setup(overrides = {}) {
  const store = new Map();
  const log = [];
  const client = {
    passwords: new Map(),
    async signIn(email, pw) {
      log.push(['signIn', email]);
      if (client.passwords.get(email) !== pw) throw new CryosparcError('bad_password', 'no');
      return { cookie: { name: 'cryosparc.session', value: `c${log.length}` }, user: {} };
    },
    valid: true,
    async isValid() { log.push(['isValid']); return client.valid; },
    async signOut(cookie) { log.push(['signOut', cookie.value]); },
    ...overrides.client
  };
  const secrets = {
    get: async k => store.get(k) || null,
    set: async (k, v) => { store.set(k, v); return true; }
  };
  let t = 1000;
  const svc = createSignIn({
    client, secrets,
    setPassword: overrides.setPassword || (async (email, pw) => { log.push(['set', email]); client.passwords.set(email, pw); }), now: () => t,
    findAccount: overrides.findAccount || (async () => ({ email: 'a@b.c', name: 'ann' })),
    record: async (...a) => log.push(['record', ...a])
  });
  return { svc, store, log, client, tick: ms => { t += ms; } };
}

test('first sign-in sets a random password, keeps it encrypted-side, signs in', async () => {
  const { svc, store, log } = setup();
  const out = await svc.openSession({ id: 7 }, 'tok');
  assert.equal(out.ok, true);
  assert.equal(out.cookie.name, 'cryosparc.session');
  const stored = JSON.parse(store.get('pw.7'));
  assert.equal(stored.email, 'a@b.c');
  assert.ok(stored.password.length >= 40);
  assert.deepEqual(log.filter(l => l[0] === 'set' || l[0] === 'signIn').map(l => l[0]), ['set', 'signIn']);
});

test('a second open reuses the session and sets no new password', async () => {
  const { svc, log } = setup();
  await svc.openSession({ id: 7 }, 't');
  await svc.openSession({ id: 7 }, 't');
  assert.equal(log.filter(l => l[0] === 'set' || l[0] === 'signIn').length, 2);
});

test('a new session is made after the cache time, with the same password', async () => {
  const { svc, log, tick } = setup();
  await svc.openSession({ id: 7 }, 't');
  tick(7 * 3600 * 1000);
  await svc.openSession({ id: 7 }, 't');
  assert.equal(log.filter(l => l[0] === 'set').length, 1);
  assert.equal(log.filter(l => l[0] === 'signIn').length, 2);
});

test('when cryoSPARC no longer accepts the stored password, one new one is set', async () => {
  const { svc, client, log, tick } = setup();
  await svc.openSession({ id: 7 }, 't');
  client.passwords.set('a@b.c', 'changed behind our back');
  tick(7 * 3600 * 1000);
  const out = await svc.openSession({ id: 7 }, 't');
  assert.equal(out.ok, true);
  assert.equal(log.filter(l => l[0] === 'set').length, 2);
});

test('a changed account e-mail gets a new password for the new account', async () => {
  let email = 'a@b.c';
  const { svc, log, tick } = setup({ findAccount: async () => ({ email, name: 'x' }) });
  await svc.openSession({ id: 7 }, 't');
  email = 'new@b.c';
  tick(1);
  await svc.openSession({ id: 7 }, 't');
  assert.deepEqual(log.filter(l => l[0] === 'set').map(l => l[1]), ['a@b.c', 'new@b.c']);
});

test('a person with no cryoSPARC account gets { ok: false } and nothing is set', async () => {
  const { svc, log } = setup({ findAccount: async () => null });
  assert.deepEqual(await svc.openSession({ id: 7 }, 't'), { ok: false, reason: 'no_account' });
  assert.equal(log.length, 0);
});

test('two opens at once make one sign-in', async () => {
  const { svc, log } = setup();
  await Promise.all([svc.openSession({ id: 7 }, 't'), svc.openSession({ id: 7 }, 't')]);
  assert.equal(log.filter(l => l[0] === 'signIn').length, 1);
});

test('closing the session signs out on cryoSPARC and forgets it', async () => {
  const { svc, log } = setup();
  await svc.openSession({ id: 7 }, 't');
  await svc.closeSession(7);
  assert.ok(log.some(l => l[0] === 'signOut'));
  await svc.openSession({ id: 7 }, 't');
  assert.equal(log.filter(l => l[0] === 'signIn').length, 2);
});

test('cookieFor signs in again from the stored password after invalidate, with no MFF token', async () => {
  const { svc, log } = setup();
  await svc.openSession({ id: 7 }, 't');
  svc.invalidate(7);
  const c = await svc.cookieFor(7);
  assert.equal(c.name, 'cryosparc.session');
  assert.equal(log.filter(l => l[0] === 'signIn').length, 2);
  assert.equal(log.filter(l => l[0] === 'set').length, 1);
});

test('cookieFor renews the password once when cryoSPARC no longer accepts it', async () => {
  const { svc, client, log } = setup();
  await svc.openSession({ id: 7 }, 't');
  client.passwords.set('a@b.c', 'changed');
  svc.invalidate(7);
  assert.ok(await svc.cookieFor(7));
  assert.equal(log.filter(l => l[0] === 'set').length, 2);
});

test('cookieFor gives nothing for a person who never signed in', async () => {
  const { svc } = setup();
  assert.equal(await svc.cookieFor(99), null);
});

test('many requests at once make one sign-in', async () => {
  const { svc, log } = setup();
  await svc.openSession({ id: 7 }, 't');
  svc.invalidate(7);
  await Promise.all([svc.cookieFor(7), svc.cookieFor(7), svc.cookieFor(7)]);
  assert.equal(log.filter(l => l[0] === 'signIn').length, 2);
});

test('opening the page signs in again when cryoSPARC no longer knows the cached session', async () => {
  const { svc, client, log } = setup();
  await svc.openSession({ id: 7 }, 't');
  client.valid = false;
  await svc.openSession({ id: 7 }, 't');
  assert.equal(log.filter(l => l[0] === 'signIn').length, 2);
  assert.equal(log.filter(l => l[0] === 'set').length, 1);
});

test('cookieFor asks cryoSPARC at most every 30 s, and renews a lost session', async () => {
  const { svc, client, log, tick } = setup();
  await svc.openSession({ id: 7 }, 't');
  const checks = () => log.filter(l => l[0] === 'isValid').length;
  const before = checks();
  await svc.cookieFor(7); await svc.cookieFor(7);
  assert.equal(checks(), before);
  tick(31000);
  await svc.cookieFor(7);
  assert.equal(checks(), before + 1);
  client.valid = false;
  tick(31000);
  const c = await svc.cookieFor(7);
  assert.ok(c);
  assert.equal(log.filter(l => l[0] === 'signIn').length, 2);
});

test('a password that cannot be kept is a setup fault', async () => {
  const noStore = createSignIn({
    client: {}, setPassword: async () => {},
    secrets: { get: async () => null, set: async () => false },
    findAccount: async () => ({ email: 'a@b.c' })
  });
  await assert.rejects(noStore.openSession({ id: 1 }, 't'), e => e.code === 'no_store');
});

test('a core without the secret store is a setup fault, and nothing is set', async () => {
  const log = [];
  const svc = createSignIn({
    client: {}, setPassword: async () => log.push('set'), secrets: undefined,
    findAccount: async () => ({ email: 'a@b.c' })
  });
  await assert.rejects(svc.openSession({ id: 1 }, 't'), e => e.code === 'no_store');
  assert.deepEqual(log, []);
});

test('a failure while setting the password reaches the caller as it is', async () => {
  const { svc } = setup({ setPassword: async () => { throw new CryosparcError('not_running', 'down'); } });
  await assert.rejects(svc.openSession({ id: 1 }, 't'), e => e.code === 'not_running');
});
