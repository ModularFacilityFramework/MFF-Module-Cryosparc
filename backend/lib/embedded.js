// cryoSPARC shown through core's shared embedded-app part (coreApi.createEmbeddedApp),
// at the ROOT of the apps address: cryoSPARC's web app only works at a host root
// (absolute /assets, /api, /login, /logout, /websocket).
//
// Core keeps the session cookie on the server (cookies: 'hold') and sends it as
// a Cookie header on every proxied request and WebSocket: the browser never
// holds cryoSPARC's cookie. `prepare` runs once per ticket, i.e. each time the
// page opens, so the cookie is fresh each time.
const { SESSION_COOKIE } = require('./cryosparcClient');
const { refusal } = require('./errors');

const NO_ACCOUNT = 'You do not have a cryoSPARC account yet. Ask the facility to create one.';

// A person with no cryoSPARC account is not a fault: they are told what to ask for.
const noAccount = () => Object.assign(new Error(NO_ACCOUNT), { status: 403 });

function createPrepare(signIn) {
  return async function prepare({ user, req }) {
    let out;
    try {
      out = await signIn.openSession(user, req.headers.authorization);
    } catch (err) {
      // The page says exactly what is wrong (errors.js); the detail is only logged.
      console.error('[cryosparc] sign-in failed:', err.code || 'unexpected', err.message);
      throw refusal(err);
    }
    if (!out.ok) throw noAccount();
    return { cookies: { [SESSION_COOKIE]: out.cookie.value } };
  };
}

// Runs before EVERY proxied request. cryoSPARC's own sign-in page must never be
// shown: the cookie sent is always one that is signed in, renewed from the
// MFF-held password when the session was lost. The person logging out inside
// cryoSPARC drops the session, so the next request signs in again.
function createUpstream(signIn) {
  return async function upstream({ user, req, path }) {
    const method = String((req && req.method) || '').toUpperCase();
    if (method === 'POST' && /^\/api\/auth\/(keycloak-)?logout\/?$/i.test(String(path || ''))) {
      signIn.invalidate(user.id);
      return null;
    }
    let cookie;
    try {
      cookie = await signIn.cookieFor(user.id);
    } catch (err) {
      console.error('[cryosparc] could not renew the cryoSPARC session:', err.code || '', err.message);
      return null;
    }
    return cookie ? { cookies: { [SESSION_COOKIE]: cookie.value } } : null;
  };
}

// Runs AFTER cryoSPARC answers 401, 403 or a redirect. A 401 or a redirect to
// its /login page means the session was lost: sign in again from the MFF-held
// password and have core ask once more with the new cookie, so the person never
// sees cryoSPARC's sign-in page. Anything else (a 403 for a project that is not
// theirs) is passed on as it is.
function createUpstreamResponse(signIn) {
  const toLogin = location => /^(https?:\/\/[^/]+)?\/login(\/|\?|#|$)/i.test(String(location || ''));
  return async function upstreamResponse({ user, status, location }) {
    if (!(status === 401 || (status >= 300 && status < 400 && toLogin(location)))) return null;
    try {
      signIn.invalidate(user.id);
      const cookie = await signIn.cookieFor(user.id);
      return cookie ? { retryWith: { cookies: { [SESSION_COOKIE]: cookie.value } } } : null;
    } catch (err) {
      console.error('[cryosparc] could not renew the cryoSPARC session:', err.code || '', err.message);
      return null;
    }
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
    upstream: createUpstream(signIn),
    upstreamResponse: createUpstreamResponse(signIn),
    page: 'app',
    label: 'cryoSPARC'
  });
}

module.exports = { createPrepare, createUpstream, createUpstreamResponse, registerEmbeddedApp, NO_ACCOUNT };
