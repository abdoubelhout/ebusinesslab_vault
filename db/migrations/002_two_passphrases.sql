-- Separate passphrases: one for viewers, one for the administrator.
ALTER TABLE vault.security RENAME COLUMN passphrase_hash TO viewer_passphrase_hash;
ALTER TABLE vault.security RENAME COLUMN passphrase_is_initial TO viewer_passphrase_is_initial;
ALTER TABLE vault.security RENAME COLUMN changed_at TO viewer_changed_at;
ALTER TABLE vault.security
  ADD COLUMN admin_passphrase_hash text,
  ADD COLUMN admin_passphrase_is_initial boolean NOT NULL DEFAULT true,
  ADD COLUMN admin_changed_at timestamptz NOT NULL DEFAULT now();
-- An existing vault starts with the old shared passphrase for both roles. Change the admin one right away.
UPDATE vault.security SET admin_passphrase_hash = viewer_passphrase_hash, admin_passphrase_is_initial = true;
ALTER TABLE vault.security ALTER COLUMN admin_passphrase_hash SET NOT NULL;

-- The admin passphrase now identifies the administrator, so authorising browsers is no longer needed.
DELETE FROM vault.sessions;
ALTER TABLE vault.sessions DROP COLUMN device_id;
DROP TABLE vault.enrollment_codes;
DROP TABLE vault.admin_devices;
