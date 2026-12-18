// cryoSPARC shown through core's shared embedded-app part (coreApi.createEmbeddedApp),
// at the ROOT of the apps address: cryoSPARC's web app only works at a host root
// (absolute /assets, /api, /login, /logout, /websocket).
//
// Core keeps the session cookie on the server (cookies: 'hold') and sends it as
// a Cookie header on every proxied request and WebSocket: the browser never
// holds cryoSPARC's cookie. `prepare` runs once per ticket, i.e. each time the
// page opens, so the cookie is fresh each time.
const { SESSION_COOKIE } = require('./cryosparcClient');

const NO_ACCOUNT = 'You do not have a cryoSPARC account yet. Ask the facility to create one.';

function refusal(status, message) {
  return Object.assign(new Error(message), { status });
}

function createPrepare(signIn) {
  return async function prepare({ user, req }) {
    let out;
    try {
      out = await signIn.openSession(user, req.headers.authorization);
    } catch (err) {
      console.error('[cryosparc] sign-in failed:', err.code || '', err.message);
      throw refusal(503, 'cryoSPARC could not be opened. Try again in a moment.');
    }
    if (!out.ok) throw refusal(403, NO_ACCOUNT);
    return { cookies: { [SESSION_COOKIE]: out.cookie.value } };
  };
}

// Returns the embedded app, or null on a core without the shared part.
function registerEmbeddedApp(coreApi, { router, settings, signIn }) {
  if (typeof coreApi.createEmbeddedApp !== 'function') {
    console.warn('[cryosparc] this core has no createEmbeddedApp: the page will say it needs a newer core');
    return null;
  }
  return coreApi.createEmbeddedApp({
    router,
    root: true,
    target: settings.webUrl,
    cookies: 'hold',
    prepare: createPrepare(signIn),
    page: 'app',
    label: 'cryoSPARC'
  });
}

module.exports = { createPrepare, registerEmbeddedApp, NO_ACCOUNT };
