// Notes in cryosparc_links who was linked to which cryoSPARC account and when.
// Never holds a password. A failure here never stops a sign-in.
function createRecorder(pool) {
  return async function record(userId, email, event) {
    let conn;
    try {
      conn = await pool.getConnection();
      const column = event === 'password_set' ? 'password_set_at' : 'last_sign_in_at';
      await conn.query(
        `INSERT INTO cryosparc_links (user_id, cryosparc_email, ${column}) VALUES (?, ?, NOW())
         ON DUPLICATE KEY UPDATE cryosparc_email = VALUES(cryosparc_email), ${column} = NOW()`,
        [userId, email]
      );
    } catch (err) {
      console.error('[cryosparc] could not note the link:', err.message);
    } finally {
      if (conn) conn.release();
    }
  };
}

module.exports = { createRecorder };
