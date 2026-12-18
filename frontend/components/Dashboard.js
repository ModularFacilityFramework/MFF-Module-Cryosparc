// The module's one page: cryoSPARC, shown in a frame filling the page. cryoSPARC
// is served by the web server at the root of the same host as MFF, so the frame
// is same-site and the session cookie goes with it. When the page opens, MFF's
// server signs the person in (POST /cryosparc/open) and gives the browser
// cryoSPARC's session cookie; only then is the frame loaded. Nobody types a
// cryoSPARC password. A fault shows its plain message here instead of the frame.
//
// The frame keeps its last address per user (core's usePageState), so leaving
// the page and coming back, or reloading, reopens cryoSPARC where the person was.
//
// Access is core's: this page only asks which pages the person has.
import React, { useEffect, useRef, useState } from 'react';
import manifest from '../../module.manifest.json';

const PAGE_KEY = 'app';
const START = '/browse';

const messageOf = err => (err && err.response && err.response.data && err.response.data.error)
  || 'MFF could not reach its own server to open cryoSPARC. Try again in a minute.';

// MFF's own pages live under one first path segment of this host (for example
// /MFF-cloud); an address there is never cryoSPARC's, and is never kept.
const mffPrefix = () => {
  const first = window.location.pathname.split('/')[1];
  return first ? `/${first}` : null;
};

const isKeepable = value => {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value === '/') return false;
  const prefix = mffPrefix();
  return !(prefix && (value === prefix || value.startsWith(`${prefix}/`) || value.startsWith(`${prefix}?`)));
};

function Dashboard({ coreApi }) {
  const { api, useModuleAccess, usePageState } = coreApi;
  const { loading, pages } = useModuleAccess(manifest.id);
  const { HelpIcon } = coreApi.ui;
  const [address, setAddress] = usePageState(`${manifest.id}.${PAGE_KEY}.address`, START, isKeepable);
  const [ready, setReady] = useState(false); // signed in: the cookie is set, the frame may load
  const [error, setError] = useState('');
  const frame = useRef(null);
  const addressNow = useRef(address); // the saved address as of the latest render
  const startAt = useRef(START); // the frame's first address, taken when it loads; later moves are the frame's own
  addressNow.current = address;

  const allowed = !pages || pages.includes(PAGE_KEY);

  useEffect(() => {
    if (loading || !allowed) return undefined;
    let live = true;
    api.post('/cryosparc/open', {})
      .then(() => { if (live) { startAt.current = addressNow.current; setReady(true); } })
      .catch(err => { if (live) setError(messageOf(err)); });
    return () => { live = false; };
  }, [api, loading, allowed]);

  // Remember where the person is inside cryoSPARC. The frame is on this site,
  // so its address can be read.
  useEffect(() => {
    if (!ready) return undefined;
    const timer = setInterval(() => {
      try {
        const w = frame.current && frame.current.contentWindow;
        if (!w) return;
        const here = `${w.location.pathname}${w.location.search}`;
        if (isKeepable(here) && here !== address) setAddress(here);
      } catch (e) { /* the frame is between pages */ }
    }, 1000);
    return () => clearInterval(timer);
  }, [ready, address, setAddress]);

  if (loading) return <div className="mff-loading">Loading...</div>;
  if (!allowed) return <div className="mff-empty">This page is not open to you.</div>;

  let body;
  if (error) body = <div className="mff-error">{error}</div>;
  else if (!ready) body = <div className="mff-loading">Opening cryoSPARC...</div>;
  else {
    const offset = coreApi.focusMode === true ? 60 : 120;
    body = (
      <iframe
        ref={frame}
        title="cryoSPARC"
        src={`${window.location.protocol}//${window.location.host}${startAt.current}`}
        style={{ width: '100%', height: `calc(100vh - ${offset}px)`, border: 0 }}
      />
    );
  }

  return (
    <div>
      <div className="mff-tabs mff-subtabs" role="tablist">
        <span className="mff-spacer" />
        <HelpIcon module={manifest.id} page={PAGE_KEY} label="cryoSPARC" />
      </div>
      {body}
    </div>
  );
}

export default Dashboard;
