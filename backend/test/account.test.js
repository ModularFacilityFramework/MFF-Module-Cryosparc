const test = require('node:test');
const assert = require('node:assert/strict');
const { createAccountFinder } = require('../lib/account');

const finder = result => createAccountFinder({ callModule: async () => result });

test('a found account gives its e-mail, name and login', async () => {
  const f = finder({ ok: true, status: 200, data: { found: true, cryosparcEmail: 'a@b.c', cryosparcName: 'Ann', cryosparcLogin: 'ann' } });
  assert.deepEqual(await f({ id: 1 }, 't'), { email: 'a@b.c', name: 'Ann', login: 'ann' });
});

test('found: false is no account', async () => {
  assert.equal(await finder({ ok: true, status: 200, data: { found: false, mffUsername: 'x' } })({ id: 1 }, 't'), null);
});

const codeOf = async result => {
  try { await finder(result)({ id: 1 }, 't'); } catch (e) { return e.code; }
  return null;
};

test('CryoEM not installed, refusing, or unable to read cryoSPARC are three different faults', async () => {
  assert.equal(await codeOf({ ok: false, status: 404, notInstalled: true, error: 'x' }), 'cryoem_missing');
  assert.equal(await codeOf({ ok: false, status: 403, error: 'no' }), 'cryoem_refused');
  assert.equal(await codeOf({ ok: false, status: 503, error: 'down' }), 'cryoem_unreadable');
  assert.equal(await codeOf({ ok: false, status: 503, error: "cryoSPARC refused MFF's sign-in (401)" }), 'cryoem_signin_refused');
  assert.equal(await codeOf({ ok: false, status: 0, error: 'network' }), 'cryoem_unreadable');
});
