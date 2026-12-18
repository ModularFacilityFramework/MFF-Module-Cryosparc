const test = require('node:test');
const assert = require('node:assert/strict');
const { createAccountFinder, parseUserList } = require('../lib/account');

const TABLE = [
  '\u250f\u2501\u2501\u2513',
  '\u2503 Username \u2503 Email \u2503 Admin \u2503 ID \u2503',
  '\u2521\u2501\u2501\u2529',
  '\u2502 namlb    \u2502 a.b@x.org     \u2502 True  \u2502 111 \u2502',
  '\u2502 npl55    \u2502 p.l@x.org     \u2502 False \u2502 222 \u2502',
  '\u2514\u2500\u2500\u2518'
].join('\n');

function finder(result, calls = []) {
  let t = 0;
  const f = createAccountFinder(async (args, input, env) => { calls.push({ args, env }); return result; }, { now: () => t });
  return { f, calls, tick: ms => { t += ms; } };
}

test('the table is read row by row', () => {
  assert.deepEqual(parseUserList(TABLE), [{ name: 'namlb', email: 'a.b@x.org' }, { name: 'npl55', email: 'p.l@x.org' }]);
});

test('the person is found by their MFF user name, in any letter case, from cryoSPARC\'s own list', async () => {
  const { f, calls } = finder({ code: 0, stdout: TABLE, stderr: '' });
  assert.deepEqual(await f({ id: 1, username: 'NPL55' }), { email: 'p.l@x.org', name: 'NPL55', login: 'npl55' });
  assert.deepEqual(calls[0].args, ['user', 'list']);
  assert.equal(calls[0].env.COLUMNS, '1000');
});

test('no user name, or no matching account, is no account', async () => {
  const { f } = finder({ code: 0, stdout: TABLE, stderr: '' });
  assert.equal(await f({ id: 1, username: '' }), null);
  assert.equal(await f({ id: 1 }), null);
  assert.equal(await f({ id: 1, username: 'nobody' }), null);
});

test('the list is kept, and read again only for a name it does not have', async () => {
  const { f, calls, tick } = finder({ code: 0, stdout: TABLE, stderr: '' });
  await f({ username: 'namlb' }); await f({ username: 'npl55' });
  assert.equal(calls.length, 1);
  await f({ username: 'new' });
  assert.equal(calls.length, 1); // list is younger than 15 s
  tick(20000);
  await f({ username: 'new' });
  assert.equal(calls.length, 2);
});

test('a list that cannot be read is list_failed, not "no account"', async () => {
  for (const result of [{ code: 1, stdout: '', stderr: 'boom' }, { code: 0, stdout: 'nothing', stderr: '' }]) {
    await assert.rejects(finder(result).f({ username: 'namlb' }), e => e.code === 'list_failed');
  }
});
