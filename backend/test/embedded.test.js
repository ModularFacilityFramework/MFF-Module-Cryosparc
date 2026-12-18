const test = require('node:test');
const assert = require('node:assert/strict');
const { createPrepare, registerEmbeddedApp, NO_ACCOUNT } = require('../lib/embedded');

const req = { headers: { authorization: 'Bearer t' } };

test('prepare hands core the cryoSPARC cookie value', async () => {
  const prepare = createPrepare({ openSession: async (u, t) => { assert.equal(t, 'Bearer t'); return { ok: true, cookie: { name: 'cryosparc.session', value: 'v' } }; } });
  assert.deepEqual(await prepare({ user: { id: 1 }, req }), { cookies: { 'cryosparc.session': 'v' } });
});

test('prepare refuses a person with no account, with the plain message', async () => {
  const prepare = createPrepare({ openSession: async () => ({ ok: false, reason: 'no_account' }) });
  await assert.rejects(prepare({ user: { id: 1 }, req }), e => e.status === 403 && e.message === NO_ACCOUNT);
});

test('prepare says "try again" when cryoSPARC or cryoem fails, with no details', async () => {
  const prepare = createPrepare({ openSession: async () => { throw new Error('secret detail at 10.0.0.1'); } });
  const orig = console.error; console.error = () => {};
  try {
    await assert.rejects(prepare({ user: { id: 1 }, req }), e => e.status === 503 && !/10\.0/.test(e.message));
  } finally { console.error = orig; }
});

test('registers the app at the root with the cookie held on the server', () => {
  let opts;
  const router = {};
  registerEmbeddedApp({ createEmbeddedApp: o => { opts = o; return {}; } }, { router, settings: { webUrl: 'http://127.0.0.1:61000' }, signIn: {} });
  assert.equal(opts.root, true);
  assert.equal(opts.cookies, 'hold');
  assert.equal(opts.target, 'http://127.0.0.1:61000');
  assert.equal(opts.router, router);
  assert.equal(opts.page, 'app');
});

test('an older core without createEmbeddedApp is tolerated', () => {
  const orig = console.warn; console.warn = () => {};
  try { assert.equal(registerEmbeddedApp({}, { router: {}, settings: {}, signIn: {} }), null); } finally { console.warn = orig; }
});

const { createUpstream } = require('../lib/embedded');

test('upstream sends the current signed-in cookie on every request', async () => {
  const up = createUpstream({ cookieFor: async () => ({ name: 'cryosparc.session', value: 'fresh' }), invalidate() {} });
  assert.deepEqual(await up({ user: { id: 1 }, req: { method: 'GET' }, path: '/api/x' }), { cookies: { 'cryosparc.session': 'fresh' } });
});

test('upstream forgets the session when the person logs out inside cryoSPARC', async () => {
  const dropped = [];
  const up = createUpstream({ cookieFor: async () => { throw new Error('not called'); }, invalidate: id => dropped.push(id) });
  assert.equal(await up({ user: { id: 3 }, req: { method: 'POST' }, path: '/logout' }), null);
  assert.deepEqual(dropped, [3]);
});

test('upstream never fails the request when the renewal fails', async () => {
  const orig = console.error; console.error = () => {};
  try {
    const up = createUpstream({ cookieFor: async () => { throw new Error('down'); }, invalidate() {} });
    assert.equal(await up({ user: { id: 1 }, req: { method: 'GET' }, path: '/' }), null);
  } finally { console.error = orig; }
});
