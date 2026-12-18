// Every fault this module can hit, as one error with a `code`, and the plain
// words the person sees for each code. The page never shows a technical detail
// (those go to the server log) and says "try again" ONLY for a fault that really
// passes by itself (cryoSPARC down, busy or restarting). A setup fault says
// exactly what is missing and who has to fix it.
class CryosparcError extends Error {
  constructor(code, message, extra = {}) {
    super(message || code);
    this.name = 'CryosparcError';
    this.code = code;
    Object.assign(this, extra); // email, status, ... only for the message
  }
}

const TELL_ADMIN = 'Tell an administrator.';
const SEE_LOG = 'The reason is in the MFF server log (lines starting with [cryosparc]).';

// code -> [HTTP status, message(err)]. 503 = a real temporary fault; 409 = a
// setup fault that waiting will not fix (the status core shows its own plain
// messages with).
const MESSAGES = {
  // cryoSPARC itself
  not_running: [503, () => 'cryoSPARC is not running on this server right now. Try again in a few minutes. If it stays like this, tell the facility.'],
  unavailable: [503, () => 'cryoSPARC is not answering: it may be busy or restarting. Try again in a minute.'],
  command_timeout: [503, () => 'cryoSPARC did not finish setting up your sign-in in time: it may be busy. Try again in a minute.'],
  // setting the person's password with cryoSPARC's own command
  no_root: [409, () => `cryoSPARC is running, but MFF could not find the folder it is installed in, so it cannot run cryoSPARC's own password command. ${TELL_ADMIN} ${SEE_LOG}`],
  no_command: [409, () => `MFF cannot run cryoSPARC's own password command (cryosparcm is missing, or the account that runs MFF may not run it). ${TELL_ADMIN} ${SEE_LOG}`],
  command_failed: [409, () => `cryoSPARC's own password command failed, so MFF could not sign you in. ${TELL_ADMIN} ${SEE_LOG}`],
  // the person's account
  no_user: [409, e => `cryoSPARC has no account with the e-mail ${e.email || 'the one CryoEM gave'}, although the CryoEM module says it should. Ask the facility to check your cryoSPARC account.`],
  bad_password: [409, e => `cryoSPARC did not accept the password MFF set for your account${e.email ? ` (${e.email})` : ''}. ${TELL_ADMIN} ${SEE_LOG}`],
  no_cookie: [409, () => `cryoSPARC accepted the sign-in but gave no session, so it may be a cryoSPARC version MFF does not know. ${TELL_ADMIN}`],
  // core's encrypted store, where each person's password is kept
  no_store: [409, () => `MFF cannot keep your cryoSPARC password safely: core's encrypted store for module secrets is not available (it needs core 0.1.350 or newer, with DATA_ENCRYPTION_KEY set). ${TELL_ADMIN}`],
  // finding the person's account through CryoEM
  cryoem_missing: [409, () => `The CryoEM module is not installed, and this module needs it to find your cryoSPARC account. ${TELL_ADMIN}`],
  cryoem_refused: [409, e => `The CryoEM module would not tell MFF which cryoSPARC account is yours (it answered ${e.status || 'with an error'}). ${TELL_ADMIN} ${SEE_LOG}`],
  cryoem_signin_refused: [409, () => `cryoSPARC refused the CryoEM module's own sign-in, so MFF cannot find which cryoSPARC account is yours. cryoSPARC itself is running. An administrator must check the CryoEM module's cryoSPARC sign-in. ${SEE_LOG}`],
  cryoem_unreadable: [503, () => 'The CryoEM module could not read the list of cryoSPARC accounts: cryoSPARC may be down or busy. Try again in a minute.']
};

const UNKNOWN = [409, () => `MFF hit an unexpected error while opening cryoSPARC. ${TELL_ADMIN} ${SEE_LOG}`];

// -> { status, message } for any error thrown while opening cryoSPARC.
function explain(err) {
  const entry = (err && MESSAGES[err.code]) || UNKNOWN;
  return { status: entry[0], message: entry[1](err || {}) };
}

// An error core's embedded-app part shows to the person (it reads .status).
function refusal(err) {
  const { status, message } = explain(err);
  return Object.assign(new Error(message), { status });
}

// A person with no cryoSPARC account is not a fault: they are told what to ask for.
const NO_ACCOUNT = 'You do not have a cryoSPARC account yet. Ask the facility to create one.';

module.exports = { CryosparcError, explain, refusal, MESSAGES, NO_ACCOUNT };
