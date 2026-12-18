-- This module's own tables. No migrations, ever - this file is the single
-- source of truth for this module's schema, edited directly. Every table MUST
-- be prefixed with module.manifest.json's tablePrefix ("cryosparc_").
--
-- Imported by mff-core's moduleDatabaseProvisioner.js into this module's own
-- database (mff_module_<id>).
--
-- The module keeps no passwords here: each person's cryoSPARC password is in
-- core's encrypted store (coreApi.secrets). This table only records who was
-- linked to which cryoSPARC account and when, for support.

CREATE TABLE IF NOT EXISTS cryosparc_links (
  user_id BIGINT NOT NULL PRIMARY KEY,
  cryosparc_email VARCHAR(255) NOT NULL,
  password_set_at TIMESTAMP NULL,
  last_sign_in_at TIMESTAMP NULL
  -- No FK to setup_users(id): that table is in core's own database.
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
