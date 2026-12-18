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

test('an unreadable cryoSPARC is an error, not "no account"', async () => {
  await assert.rejects(finder({ ok: false, status: 503, data: { error: 'down' }, error: 'down' })({ id: 1 }, 't'), /503/);
});
