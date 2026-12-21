// This module's part of core's daily report (core v0.1.379) - see "A module's
// part of the daily report" in docs/MFF-Core_module-core-api.md.
//
// Core calls the function once for one day: `day` is 'YYYY-MM-DD', `from` and
// `to` are Dates (`to` not included). The module records only who is linked to
// which cryoSPARC account, and the last time each person was signed in, so the
// report counts from that. It reports no fault: a refused sign-in is shown to
// the person on the page itself.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

function dayMonthYear(day) {
  const [y, m, d] = String(day).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

module.exports = function buildDailyReport(moduleApi) {
  return async function dailyReport({ day, from, to }) {
    let row;
    const conn = await moduleApi.pool.getConnection();
    try {
      [row] = await conn.query(
      `SELECT COUNT(*) AS linked,
              COALESCE(SUM(last_sign_in_at >= ? AND last_sign_in_at < ?), 0) AS signed_in,
              COALESCE(SUM(password_set_at >= ? AND password_set_at < ?), 0) AS new_links
         FROM cryosparc_links`,
      [from, to, from, to]
      );
    } finally {
      conn.release();
    }
    const linked = Number(row.linked);
    const signedIn = Number(row.signed_in);
    const newLinks = Number(row.new_links);
    const when = dayMonthYear(day);

    let sentence;
    if (signedIn === 0) sentence = `Nobody opened cryoSPARC on ${when}.`;
    else if (signedIn === 1) sentence = `One person opened cryoSPARC on ${when}.`;
    else sentence = `${signedIn} people opened cryoSPARC on ${when}.`;
    if (newLinks > 0) sentence += newLinks === 1 ? ' One person was linked to a cryoSPARC account.' : ` ${newLinks} people were linked to a cryoSPARC account.`;

    return {
      light: 'ok',
      sentence,
      figures: [
        { label: 'People who opened it', value: String(signedIn) },
        { label: 'Newly linked', value: String(newLinks) },
        { label: 'People linked in all', value: String(linked) }
      ],
      links: [{ label: 'cryoSPARC', path: '/cryosparc' }]
    };
  };
};
