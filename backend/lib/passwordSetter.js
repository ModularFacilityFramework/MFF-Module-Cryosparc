// Sets a person's cryoSPARC password with cryoSPARC's OWN command:
//   <master folder>/bin/cryosparcm user resetpassword --email=<e-mail>
// It needs no cryoSPARC admin password, only to run as the account that runs
// cryoSPARC (the same one that runs MFF's backend). The password is given on
// the command's standard input (typed twice, for its confirmation prompt),
// never on the command line, and is never logged.
//
// The master folder is found from the running cryoSPARC: the program that
// listens on the configured web address tells us where it is installed
// (CRYOSPARC_ROOT_DIR in its environment, else the folder of its program).
// There is no setting for it.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { CryosparcError } = require('./errors');

const COMMAND_TIMEOUT_MS = 90 * 1000;
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]', '0.0.0.0']);

// Process ids listening on a TCP port of this server (only this account's own
// processes are named by `ss`, which is the account that runs cryoSPARC).
function listeningPids(port) {
  return new Promise((resolve, reject) => {
    execFile('ss', ['-ltnpH', `sport = :${port}`], { timeout: 10000 }, (err, stdout) => {
      if (err) return reject(err);
      const pids = new Set();
      for (const m of String(stdout).matchAll(/pid=(\d+)/g)) pids.add(Number(m[1]));
      resolve([...pids]);
    });
  });
}

function rootOfProcess(pid) {
  try {
    const env = fs.readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0');
    const line = env.find(l => l.startsWith('CRYOSPARC_ROOT_DIR='));
    if (line && line.length > 'CRYOSPARC_ROOT_DIR='.length) return line.slice('CRYOSPARC_ROOT_DIR='.length);
  } catch (e) { /* not readable: try the program's own path */ }
  try {
    const exe = fs.readlinkSync(`/proc/${pid}/exe`);
    const i = exe.indexOf('/.pixi/');
    if (i > 0) return exe.slice(0, i);
  } catch (e) { /* gone or not ours */ }
  return null;
}

// The master folder of the cryoSPARC serving `webUrl`.
async function findMasterFolder(webUrl, deps = {}) {
  const pidsOn = deps.listeningPids || listeningPids;
  const rootOf = deps.rootOfProcess || rootOfProcess;
  let url;
  try { url = new URL(webUrl); } catch (e) { throw new CryosparcError('not_local', `bad web address ${webUrl}`); }
  if (!LOCAL_HOSTS.has(url.hostname) && url.hostname !== os.hostname()) {
    throw new CryosparcError('not_local', `${url.hostname} is not this server`);
  }
  const port = url.port || (url.protocol === 'https:' ? 443 : 80);
  let pids;
  try { pids = await pidsOn(port); } catch (err) {
    throw new CryosparcError('no_root', `could not list what listens on port ${port}: ${err.message}`);
  }
  if (!pids.length) throw new CryosparcError('not_running', `nothing listens on port ${port}`);
  for (const pid of pids) {
    const root = rootOf(pid);
    if (root) return root;
  }
  throw new CryosparcError('no_root', `cannot read the install folder of process ${pids.join(', ')} listening on port ${port}`);
}

// Runs the command with the password on stdin. Resolves { code, stdout, stderr, timedOut }.
function runCommand(command, args, input) {
  return new Promise((resolve, reject) => {
    // detached = a session of its own, so the password prompt can never reach a
    // terminal MFF was started from: it reads standard input.
    const child = spawn(command, args, {
      detached: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { PATH: process.env.PATH, HOME: process.env.HOME, USER: process.env.USER, LOGNAME: process.env.LOGNAME, LANG: 'C.UTF-8', TERM: 'dumb' }
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; try { process.kill(-child.pid, 'SIGKILL'); } catch (e) { child.kill('SIGKILL'); } }, COMMAND_TIMEOUT_MS);
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    child.stdin.on('error', () => { /* the command ended before reading it all */ });
    child.on('error', err => { clearTimeout(timer); reject(err); });
    child.on('close', code => { clearTimeout(timer); resolve({ code, stdout, stderr, timedOut }); });
    child.stdin.end(input);
  });
}

function createPasswordSetter(settings, deps = {}) {
  const find = deps.findMasterFolder || (url => findMasterFolder(url));
  const run = deps.run || runCommand;
  const access = deps.access || (p => fs.promises.access(p, fs.constants.X_OK));

  return async function setPassword(email, password) {
    const root = await find(settings.webUrl);
    const command = path.join(root, 'bin', 'cryosparcm');
    try { await access(command); } catch (err) {
      throw new CryosparcError('no_command', `${command} cannot be run: ${err.code || err.message}`);
    }
    let result;
    try {
      result = await run(command, ['user', 'resetpassword', `--email=${email}`], `${password}\n${password}\n`);
    } catch (err) {
      throw new CryosparcError('no_command', `${command} did not start: ${err.code || err.message}`);
    }
    if (result.timedOut) throw new CryosparcError('command_timeout', 'cryosparcm user resetpassword timed out');
    if (result.code !== 0) {
      const text = `${result.stderr}\n${result.stdout}`.split(password).join('***');
      if (/NotFoundException|User .* not found/i.test(text)) {
        throw new CryosparcError('no_user', `cryoSPARC has no user ${email}`, { email });
      }
      const last = text.split('\n').map(s => s.trim()).filter(Boolean).slice(-3).join(' | ');
      throw new CryosparcError('command_failed', `cryosparcm user resetpassword exited ${result.code}: ${last}`);
    }
  };
}

module.exports = { createPasswordSetter, findMasterFolder, runCommand };
