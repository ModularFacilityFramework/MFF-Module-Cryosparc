// The module's one page: cryoSPARC's own web app, full page, signed in as the
// person (the module signs them in server-side; nobody types a cryoSPARC
// password). The module registers ONE page (frontend/index.js).
//
// Access is core's: this page only asks which pages the person has.
//
// The frame itself comes from core's shared embedded-app part (one-use ticket,
// cookie, proxy on the apps address). Until core has it, the page says so.
import React, { useEffect, useState } from 'react';
import manifest from '../../module.manifest.json';

const PAGE_KEY = 'app';

function Dashboard({ coreApi }) {
  const { api, useModuleAccess } = coreApi;
  const { loading, pages } = useModuleAccess(manifest.id);
  const { HelpIcon } = coreApi.ui;
  const [status, setStatus] = useState(null); // { hasAccount, name } once known
  const [error, setError] = useState('');

  const allowed = !pages || pages.includes(PAGE_KEY);

  useEffect(() => {
    if (loading || !allowed) return;
    api.get('/cryosparc/status')
      .then(res => setStatus(res.data))
      .catch(err => setError((err.response && err.response.data && err.response.data.error) || 'MFF could not reach its own server to check your cryoSPARC account. Try again in a minute.'));
  }, [api, loading, allowed]);

  if (loading) return <div className="mff-loading">Loading...</div>;
  if (!allowed) return <div className="mff-empty">This page is not open to you.</div>;

  // Core's shared part for showing an application in a frame: it asks the
  // module's ticket route for a ticket and shows cryoSPARC full page (the
  // module draws no frame of its own).
  const EmbeddedApp = coreApi.ui && coreApi.ui.EmbeddedApp;

  let body;
  if (error) body = <div className="mff-error">{error}</div>;
  else if (!status) body = <div className="mff-loading">Loading...</div>;
  else if (!status.hasAccount) {
    body = <div className="mff-empty">You do not have a cryoSPARC account yet. Ask the facility to create one.</div>;
  } else if (!EmbeddedApp) {
    body = <div className="mff-empty">This page needs a newer MFF-core (version 0.1.417 or later, with its shared embedded-app part). Tell an administrator.</div>;
  } else {
    body = <EmbeddedApp ticketPath={`${manifest.mountPath}/app-ticket`} to="/" title="cryoSPARC" offset={120} />;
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
