// The module's one page: a button that opens cryoSPARC. MFF serves nothing of
// cryoSPARC (it serves itself on its own port, and cannot be shown in a frame
// of an https page). The button asks MFF's server to sign the person in, which
// gives the browser cryoSPARC's session cookie, and then goes to cryoSPARC in
// the SAME tab. Nobody types a cryoSPARC password.
//
// Access is core's: this page only asks which pages the person has.
import React, { useEffect, useState } from 'react';
import manifest from '../../module.manifest.json';

const PAGE_KEY = 'app';

const messageOf = err => (err && err.response && err.response.data && err.response.data.error)
  || 'MFF could not reach its own server to open cryoSPARC. Try again in a minute.';

function Dashboard({ coreApi }) {
  const { api, useModuleAccess } = coreApi;
  const { loading, pages } = useModuleAccess(manifest.id);
  const { HelpIcon } = coreApi.ui;
  const [status, setStatus] = useState(null); // { hasAccount, name } once known
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(false);

  const allowed = !pages || pages.includes(PAGE_KEY);

  useEffect(() => {
    if (loading || !allowed) return;
    api.get('/cryosparc/status')
      .then(res => setStatus(res.data))
      .catch(err => setError(messageOf(err)));
  }, [api, loading, allowed]);

  async function openCryosparc() {
    setError('');
    setOpening(true);
    try {
      // The answer carries the session cookie for this host; cookies belong to
      // the host, not the port, so cryoSPARC receives it. Always go to the host
      // the person is already on, so the cookie matches.
      const res = await api.post('/cryosparc/open', {});
      const { protocol, port } = res.data;
      window.location.assign(`${protocol}//${window.location.hostname}:${port}/`);
    } catch (err) {
      setError(messageOf(err));
      setOpening(false);
    }
  }

  if (loading) return <div className="mff-loading">Loading...</div>;
  if (!allowed) return <div className="mff-empty">This page is not open to you.</div>;

  let body;
  if (!status && !error) body = <div className="mff-loading">Loading...</div>;
  else if (status && !status.hasAccount) {
    body = <div className="mff-empty">You do not have a cryoSPARC account yet. Ask the facility to create one.</div>;
  } else {
    body = (
      <div>
        {error && <div className="mff-error">{error}</div>}
        {status && (
          <button type="button" className="mff-btn mff-btn-primary" onClick={openCryosparc} disabled={opening}>
            {opening ? 'Opening cryoSPARC...' : 'Open cryoSPARC'}
          </button>
        )}
      </div>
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
