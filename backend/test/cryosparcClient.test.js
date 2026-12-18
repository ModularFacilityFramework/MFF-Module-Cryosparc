const test = require('node:test');
const assert = require('node:assert/strict');
const { createClient, sha256Hex, sessionCookieFrom, CryosparcError } = require('../lib/cryosparcClient');

const settings = { webUrl: 'http://web', apiUrl: 'http://api', adminUser: 'cryosparc', adminPassword: 'secret' };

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

test('signIn says unavailable when cryoSPARC does not answer or sends no cookie', async () => {
  await assert.rejects(createClient(settings, async () => { throw new Error('down'); }).signIn('a@b.c', 'p'),
    e => e instanceof CryosparcError && e.code === 'unavailable');
  await assert.rejects(createClient(settings, async () => res(200, { json: {} })).signIn('a@b.c', 'p'),
    e => e.code === 'unavailable');
});

test('setPassword runs the reset flow with the service account', async () => {
  const seen = [];
  const client = createClient(settings, async (url, init = {}) => {
    seen.push(`${init.method || 'GET'} ${url.replace(/token=.*/, 'token=T')}`);
    if (url.endsWith('/token')) {
      assert.match(init.body, new RegExp(`password=${sha256Hex('secret')}`));
      return res(200, { json: { access_token: 'adm' } });
    }
    if (url.includes(':request_reset_password')) return res(204);
    if (url.includes(':reset_password')) {
      assert.equal(JSON.parse(init.body).password, sha256Hex('newpw'));
      assert.match(url, /token=ABCD$/);
      return res(204);
    }
    assert.equal(init.headers.Authorization, 'Bearer adm');
    return res(200, { json: { reset_token: 'ABCD' } });
  });
  await client.setPassword('a@b.c', 'newpw');
  assert.equal(seen.length, 4);
  assert.ok(seen[0].endsWith('/token'));
});

test('setPassword refuses without the service account password', async () => {
  const client = createClient({ ...settings, adminPassword: '' }, async () => res(200));
  await assert.rejects(client.setPassword('a@b.c', 'p'), e => e.code === 'refused');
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
