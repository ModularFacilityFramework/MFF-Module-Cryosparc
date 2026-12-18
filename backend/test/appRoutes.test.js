const test = require('node:test');
const assert = require('node:assert/strict');
const buildRouter = require('../routes/appRoutes');
const { readSettings } = require('../lib/settings');
const { CryosparcError, explain, MESSAGES, NO_ACCOUNT } = require('../lib/errors');

const { sessionCookieLine } = buildRouter;

test('the cookie line: host-only, Path=/, HttpOnly, SameSite=Lax, never Secure', () => {
  const line = sessionCookieLine({ name: 'cryosparc.session', value: 's%3Aabc.def', maxAgeSeconds: 2592000 });
  assert.equal(line, 'cryosparc.session=s%3Aabc.def; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000');
  assert.ok(!/Secure|Domain/i.test(line));
  assert.ok(!/Max-Age/.test(sessionCookieLine({ name: 'cryosparc.session', value: 'v', maxAgeSeconds: null })));
});

function route(signIn) {
  const coreApi = { requirePage: () => (req, res, next) => next(), authenticateToken: (req, res, next) => next() };
  const router = buildRouter(coreApi, { findAccount: async () => null, signIn, settings: readSettings({ WEB_URL: 'http://nusbf.ncl.ac.uk:61000' }) });
  return router.stack.find(l => l.route && l.route.path === '/open').route.stack.pop().handle;
}

function fakeRes() {
  const res = { headers: {}, status(c) { res.code = c; return res; }, json(b) { res.body = b; return res; }, set(k, v) { res.headers[k] = v; return res; }, append(k, v) { res.headers[k] = v; return res; } };
  return res;
}

test('open answers with the cookie and the port, and nothing else of cryoSPARC', async () => {
  const res = fakeRes();
  await route({ openSession: async () => ({ ok: true, cookie: { name: 'cryosparc.session', value: 'v', maxAgeSeconds: 60 } }) })({ user: { id: 1 }, headers: {} }, res);
  assert.deepEqual(res.body, { protocol: 'http:', port: 61000 });
  assert.match(res.headers['Set-Cookie'], /^cryosparc\.session=v; Path=\/; HttpOnly; SameSite=Lax/);
});

test('open says plainly when there is no account, and sets no cookie', async () => {
  const res = fakeRes();
  await route({ openSession: async () => ({ ok: false }) })({ user: { id: 1 }, headers: {} }, res);
  assert.equal(res.code, 403);
  assert.equal(res.body.error, NO_ACCOUNT);
  assert.equal(res.headers['Set-Cookie'], undefined);
});

test('open gives the plain message of a fault, no cookie', async () => {
  const orig = console.error; console.error = () => {};
  try {
    const res = fakeRes();
    await route({ openSession: async () => { throw new CryosparcError('not_running', 'detail'); } })({ user: { id: 1 }, headers: {} }, res);
    assert.equal(res.code, 503);
    assert.match(res.body.error, /not running/);
    assert.equal(res.headers['Set-Cookie'], undefined);
  } finally { console.error = orig; }
});

test('"try again" only in temporary faults; setup faults say who must act and show no detail', () => {
  for (const code of Object.keys(MESSAGES)) {
    const { status, message } = explain(new CryosparcError(code, 'SECRETDETAIL at 10.0.0.1', { email: 'a@b.c', status: 403 }));
    assert.ok(!/SECRETDETAIL|10\.0/.test(message), code);
    if (status === 503) assert.match(message, /Try again/, code);
    else assert.ok(!/Try again/i.test(message) && /administrator|facility/i.test(message), code);
  }
  const unknown = explain(new TypeError('x is undefined'));
  assert.equal(unknown.status, 409);
  assert.ok(/unexpected/.test(unknown.message) && !/Try again/i.test(unknown.message));
});

test('settings use only the scheme and port of WEB_URL; MFF signs in on the loopback', () => {
  const s = readSettings({ WEB_URL: 'http://nusbf.ncl.ac.uk:61000/' });
  assert.deepEqual([s.protocol, s.port, s.localUrl], ['http:', 61000, 'http://127.0.0.1:61000']);
  assert.equal(readSettings({}).port, 61000);
  assert.equal(readSettings({ WEB_URL: 'not a url' }).port, 61000);
});
