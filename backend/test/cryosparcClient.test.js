const test = require('node:test');
const assert = require('node:assert/strict');
const { createClient, sha256Hex, sessionCookieFrom, CryosparcError } = require('../lib/cryosparcClient');

const settings = { localUrl: 'http://web' };

function res(status, { json, cookies = [], text } = {}) {
  const headers = new Headers();
  return {
    status, ok: status >= 200 && status < 300,
    headers: { get: n => headers.get(n), getSetCookie: () => cookies },
    json: async () => json,
    text: async () => text || ''
  };
}

test('signIn sends the SHA-256 hex and returns the session cookie', async () => {
  const calls = [];
  const client = createClient(settings, async (url, init) => {
    calls.push({ url, body: init.body && JSON.parse(init.body) });
    return res(200, { json: { user: { id: 'u1' } }, cookies: ['cryosparc.session=abc.def; Max-Age=2592000; Path=/; HttpOnly'] });
  });
  const out = await client.signIn('a@b.c', 'pw');
  assert.equal(calls[0].url, 'http://web/api/auth/login');
  assert.equal(calls[0].body.password, sha256Hex('pw'));
  assert.deepEqual(out.cookie, { name: 'cryosparc.session', value: 'abc.def', maxAgeSeconds: 2592000 });
});

test('signIn reports a wrong password and an unknown user', async () => {
  const mk = message => createClient(settings, async () => res(401, { json: { message } }));
  await assert.rejects(mk('Incorrect password').signIn('a@b.c', 'pw'), e => e.code === 'bad_password');
  await assert.rejects(mk('User not found').signIn('a@b.c', 'pw'), e => e.code === 'no_user');
});

test('signIn tells apart: no answer, an error answer, and an answer with no cookie', async () => {
  await assert.rejects(createClient(settings, async () => { throw new Error('down'); }).signIn('a@b.c', 'p'),
    e => e instanceof CryosparcError && e.code === 'unavailable');
  await assert.rejects(createClient(settings, async () => res(200, { json: {} })).signIn('a@b.c', 'p'),
    e => e.code === 'no_cookie');
  await assert.rejects(createClient(settings, async () => res(502)).signIn('a@b.c', 'p'),
    e => e.code === 'unavailable');
});

test('sessionCookieFrom ignores other cookies', () => {
  assert.equal(sessionCookieFrom(res(200, { cookies: ['other=1'] })), null);
});

test('signOut posts to /api/auth/logout with the cookie', async () => {
  let seen;
  const client = createClient(settings, async (url, init) => { seen = { url, init }; return res(200); });
  await client.signOut({ name: 'cryosparc.session', value: 'v' });
  assert.equal(seen.url, 'http://web/api/auth/logout');
  assert.equal(seen.init.headers.Cookie, 'cryosparc.session=v');
});

test('isValid: 200 yes, 401 no, an unreachable cryoSPARC counts as still valid', async () => {
  const cookie = { name: 'cryosparc.session', value: 'v' };
  assert.equal(await createClient(settings, async () => res(200)).isValid(cookie), true);
  assert.equal(await createClient(settings, async () => res(401)).isValid(cookie), false);
  assert.equal(await createClient(settings, async () => { throw new Error('down'); }).isValid(cookie), true);
  assert.equal(await createClient(settings, async () => res(502)).isValid(cookie), true);
});
