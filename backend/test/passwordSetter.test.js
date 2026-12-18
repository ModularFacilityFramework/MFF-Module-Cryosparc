const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createPasswordSetter } = require('../lib/passwordSetter');
const { createCryosparcm, findMasterFolder, runCommand } = require('../lib/cryosparcm');

const ok = { code: 0, stdout: '', stderr: '', timedOut: false };

function setter(over = {}) {
  const calls = [];
  const cryosparcm = createCryosparcm({ port: 61000 }, {
    findMasterFolder: over.find || (async () => '/m'),
    access: over.access || (async () => {}),
    run: over.run || (async (command, args, input) => { calls.push({ command, args, input }); return ok; })
  });
  return { set: createPasswordSetter(cryosparcm), calls };
}

test('runs cryoSPARC\'s own command; the password goes on stdin twice, never in the arguments', async () => {
  const { set, calls } = setter();
  await set('a@b.c', 'Pw-1_x');
  assert.equal(calls[0].command, '/m/bin/cryosparcm');
  assert.deepEqual(calls[0].args, ['user', 'resetpassword', '--email=a@b.c']);
  assert.equal(calls[0].input, 'Pw-1_x\nPw-1_x\n');
  assert.ok(!calls[0].args.join(' ').includes('Pw-1_x'));
});

const errOf = async set => { try { await set('a@b.c', 'pw'); } catch (e) { return e; } return null; };

test('a user cryoSPARC does not know is no_user, with the e-mail for the message', async () => {
  const { set } = setter({ run: async () => ({ code: 1, stderr: 'NotFoundException: User a@b.c not found\n', stdout: '', timedOut: false }) });
  const e = await errOf(set);
  assert.equal(e.code, 'no_user');
  assert.equal(e.email, 'a@b.c');
});

test('any other failure is command_failed and its text never holds the password', async () => {
  const { set } = setter({ run: async () => ({ code: 2, stderr: 'boom pw boom', stdout: '', timedOut: false }) });
  const e = await errOf(set);
  assert.equal(e.code, 'command_failed');
  assert.ok(!/\bpw\b/.test(e.message));
});

test('a command that hangs is command_timeout; one that cannot start is no_command', async () => {
  assert.equal((await errOf(setter({ run: async () => ({ code: null, stdout: '', stderr: '', timedOut: true }) }).set)).code, 'command_timeout');
  assert.equal((await errOf(setter({ access: async () => { throw Object.assign(new Error('x'), { code: 'ENOENT' }); } }).set)).code, 'no_command');
  assert.equal((await errOf(setter({ run: async () => { throw Object.assign(new Error('x'), { code: 'EACCES' }); } }).set)).code, 'no_command');
});

test('finding the master folder: not running, unreadable, found', async () => {
  const code = async deps => { try { return await findMasterFolder(61000, deps); } catch (e) { return e.code; } };
  assert.equal(await code({ listeningPids: async () => [] }), 'not_running');
  assert.equal(await code({ listeningPids: async () => { throw new Error('no ss'); } }), 'no_root');
  assert.equal(await code({ listeningPids: async () => [5, 6], rootOfProcess: () => null }), 'no_root');
  assert.equal(await code({ listeningPids: async port => { assert.equal(port, 61000); return [5, 6]; }, rootOfProcess: pid => (pid === 6 ? '/r' : null) }), '/r');
});

test('the real runner sends stdin to a program with no terminal and captures its output', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-'));
  const script = path.join(dir, 'fake');
  fs.writeFileSync(script, '#!/bin/sh\nread a; read b; echo "args:$* $EXTRA"; [ "$a" = "$b" ] && echo same >&2; exit 3\n', { mode: 0o755 });
  const out = await runCommand(script, ['x', 'y'], 'one\none\n', { EXTRA: 'e' });
  assert.equal(out.code, 3);
  assert.match(out.stdout, /args:x y e/);
  assert.match(out.stderr, /same/);
  fs.rmSync(dir, { recursive: true });
});
