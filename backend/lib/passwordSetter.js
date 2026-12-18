// Sets a person's cryoSPARC password with cryoSPARC's OWN command:
//   cryosparcm user resetpassword --email=<e-mail>
// It needs no cryoSPARC admin password. The password is given on the command's
// standard input (typed twice, for its confirmation prompt), never on the
// command line, and is never logged. See cryosparcm.js for how it is run.
const { CryosparcError } = require('./errors');

// `cryosparcm` is the runner from createCryosparcm(settings).
function createPasswordSetter(cryosparcm) {
  return async function setPassword(email, password) {
    const result = await cryosparcm(['user', 'resetpassword', `--email=${email}`], `${password}\n${password}\n`);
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

module.exports = { createPasswordSetter };
