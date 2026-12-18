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

function quiet(fn) { const o = console.error; console.error = () => {}; return fn().finally(() => { console.error = o; }); }
const failing = err => createPrepare({ openSession: async () => { throw err; } });

test('prepare says "try again" only for cryoSPARC being down or busy, with no details', async () => {
  const { CryosparcError } = require('../lib/errors');
  for (const code of ['not_running', 'unavailable', 'command_timeout', 'cryoem_unreadable']) {
    await quiet(() => assert.rejects(failing(new CryosparcError(code, 'detail at 10.0.0.1'))({ user: { id: 1 }, req }),
      e => e.status === 503 && /Try again/.test(e.message) && !/10\.0/.test(e.message)));
  }
});

test('prepare says exactly what is missing for a setup fault, and never "try again"', async () => {
  const { CryosparcError, MESSAGES } = require('../lib/errors');
  for (const code of Object.keys(MESSAGES).filter(c => MESSAGES[c][0] === 409)) {
    await quiet(() => assert.rejects(failing(new CryosparcError(code, 'SECRETDETAIL at 10.0.0.1', { email: 'a@b.c', status: 403 }))({ user: { id: 1 }, req }),
      e => e.status === 409 && !/Try again/i.test(e.message) && !/10\.0|SECRETDETAIL/.test(e.message) && /administrator|facility/i.test(e.message)));
  }
});

test('prepare says an unexpected error is unexpected, not temporary', async () => {
  await quiet(() => assert.rejects(failing(new TypeError('x is undefined'))({ user: { id: 1 }, req }),
    e => e.status === 409 && /unexpected/.test(e.message) && !/Try again/i.test(e.message) && !/undefined/.test(e.message)));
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
  assert.equal(await up({ user: { id: 3 }, req: { method: 'POST' }, path: '/api/auth/logout' }), null);
  assert.deepEqual(dropped, [3]);
});

test('upstream never fails the request when the renewal fails', async () => {
  const orig = console.error; console.error = () => {};
  try {
    const up = createUpstream({ cookieFor: async () => { throw new Error('down'); }, invalidate() {} });
    assert.equal(await up({ user: { id: 1 }, req: { method: 'GET' }, path: '/' }), null);
  } finally { console.error = orig; }
});

const { createUpstreamResponse } = require('../lib/embedded');

function responder() {
  const calls = [];
  const signIn = {
    invalidate: id => calls.push(['invalidate', id]),
    cookieFor: async id => { calls.push(['cookieFor', id]); return { name: 'cryosparc.session', value: 'new' }; }
  };
  return { calls, hook: createUpstreamResponse(signIn) };
}

test('a 401 signs in again and asks core to retry with the new cookie', async () => {
  const { calls, hook } = responder();
  const out = await hook({ user: { id: 5 }, status: 401 });
  assert.deepEqual(out, { retryWith: { cookies: { 'cryosparc.session': 'new' } } });
  assert.deepEqual(calls, [['invalidate', 5], ['cookieFor', 5]]);
});

test('a redirect to /login does the same, a redirect elsewhere does not', async () => {
  const { hook } = responder();
  assert.ok(await hook({ user: { id: 5 }, status: 302, location: '/login' }));
  assert.ok(await hook({ user: { id: 5 }, status: 302, location: 'http://127.0.0.1:61000/login?next=/' }));
  assert.equal(await hook({ user: { id: 5 }, status: 302, location: '/p/P1' }), null);
});

test('a 403 (not your project) is passed on untouched', async () => {
  const { calls, hook } = responder();
  assert.equal(await hook({ user: { id: 5 }, status: 403 }), null);
  assert.equal(calls.length, 0);
});

test('a failed renewal passes the answer on instead of throwing', async () => {
  const orig = console.error; console.error = () => {};
  try {
    const hook = createUpstreamResponse({ invalidate() {}, cookieFor: async () => { throw new Error('down'); } });
    assert.equal(await hook({ user: { id: 5 }, status: 401 }), null);
  } finally { console.error = orig; }
});
