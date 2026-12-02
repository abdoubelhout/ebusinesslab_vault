-- All objects live in schema "vault" so that Supabase's public REST API never exposes them.
CREATE SCHEMA IF NOT EXISTS vault;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='ebl_admin') THEN CREATE ROLE ebl_admin NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='ebl_viewer') THEN CREATE ROLE ebl_viewer NOLOGIN; END IF;
  EXECUTE format('GRANT ebl_admin, ebl_viewer TO %I', current_user);
END $$;

-- ---------- security tables (only the server's own connection can touch these) ----------
CREATE TABLE vault.security (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  passphrase_hash text NOT NULL,
  passphrase_is_initial boolean NOT NULL DEFAULT true,
  wrapped_data_key bytea NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE vault.admin_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  label text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
CREATE TABLE vault.enrollment_codes (
  code_hash text PRIMARY KEY,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);
CREATE TABLE vault.sessions (
  token_hash text PRIMARY KEY,
  role text NOT NULL CHECK (role IN ('admin','viewer')),
  csrf_token text NOT NULL,
  device_id uuid REFERENCES vault.admin_devices(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  reauth_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE TABLE vault.rate_limits (
  bucket text PRIMARY KEY,
  count int NOT NULL,
  window_start timestamptz NOT NULL
);

-- ---------- application tables ----------
CREATE TABLE vault.settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  idle_minutes int NOT NULL DEFAULT 30 CHECK (idle_minutes BETWEEN 5 AND 240),
  session_hours int NOT NULL DEFAULT 8 CHECK (session_hours BETWEEN 1 AND 24),
  reminder_days int NOT NULL DEFAULT 60 CHECK (reminder_days BETWEEN 1 AND 365)
);
INSERT INTO vault.settings DEFAULT VALUES;

CREATE TABLE vault.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  scope text NOT NULL CHECK (scope IN ('brand','account')),
  UNIQUE (scope, name)
);
INSERT INTO vault.categories (scope,name) VALUES
 ('account','Social media'),('account','Email'),('account','Advertising'),('account','Website & domain'),
 ('account','Technical'),('account','Software'),('account','Other'),
 ('brand','Agency'),('brand','Client');

CREATE TABLE vault.brands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT '',
  logo bytea,
  logo_mime text,
  archived_at timestamptz,
  hidden_from_viewers boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE vault.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id uuid REFERENCES vault.brands(id) ON DELETE CASCADE,
  name text NOT NULL,
  platform text NOT NULL DEFAULT 'Other',
  category text NOT NULL DEFAULT 'Other',
  account_type text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT '',
  account_url text NOT NULL DEFAULT '',
  login_url text NOT NULL DEFAULT '',
  owner text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  notes_enc bytea,
  tags text[] NOT NULL DEFAULT '{}',
  auth_methods text[] NOT NULL DEFAULT '{}',
  account_created_on date,
  hidden_from_viewers boolean NOT NULL DEFAULT false,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON vault.accounts (brand_id);
CREATE TABLE vault.account_fields (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES vault.accounts(id) ON DELETE CASCADE,
  section text NOT NULL CHECK (section IN ('general','login','identification','recovery','custom')),
  label text NOT NULL,
  field_type text NOT NULL CHECK (field_type IN ('text','password','email','url','phone','number','date','multiline')),
  is_secret boolean NOT NULL DEFAULT false,
  value_plain text,
  value_enc bytea,
  description text NOT NULL DEFAULT '',
  viewer_visible boolean NOT NULL DEFAULT true,
  remind boolean NOT NULL DEFAULT false,
  position int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- the database itself refuses a plaintext secret
  CONSTRAINT secret_never_plain CHECK (NOT is_secret OR value_plain IS NULL),
  CONSTRAINT password_is_secret CHECK (field_type <> 'password' OR is_secret)
);
CREATE INDEX ON vault.account_fields (account_id);
CREATE TABLE vault.account_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_id uuid NOT NULL REFERENCES vault.accounts(id) ON DELETE CASCADE,
  to_id uuid NOT NULL REFERENCES vault.accounts(id) ON DELETE CASCADE,
  relation text NOT NULL DEFAULT 'Linked to',
  CHECK (from_id <> to_id)
);
CREATE UNIQUE INDEX account_links_pair ON vault.account_links (LEAST(from_id,to_id), GREATEST(from_id,to_id));
CREATE TABLE vault.updates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  update_date date NOT NULL DEFAULT current_date,
  author text NOT NULL DEFAULT 'Administrator',
  category text NOT NULL DEFAULT 'General',
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high')),
  brand_id uuid REFERENCES vault.brands(id) ON DELETE SET NULL,
  account_id uuid REFERENCES vault.accounts(id) ON DELETE SET NULL,
  restricted boolean NOT NULL DEFAULT false,
  published boolean NOT NULL DEFAULT true,
  attachment_enc bytea,
  attachment_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE vault.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  message text NOT NULL,
  account_id uuid REFERENCES vault.accounts(id) ON DELETE CASCADE,
  update_id uuid REFERENCES vault.updates(id) ON DELETE CASCADE,
  admin_only boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- favourites / recents belong to a browser profile (there are no individual user accounts)
CREATE TABLE vault.favorites (
  profile_id uuid NOT NULL,
  account_id uuid NOT NULL REFERENCES vault.accounts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (profile_id, account_id)
);
CREATE TABLE vault.recents (
  profile_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('brand','account')),
  item_id uuid NOT NULL,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (profile_id, kind, item_id)
);
CREATE TABLE vault.audit_log (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor_role text NOT NULL,
  actor_ref text NOT NULL DEFAULT '',
  action text NOT NULL,
  target_type text NOT NULL DEFAULT '',
  target_id text NOT NULL DEFAULT '',
  detail text NOT NULL DEFAULT ''
);

-- ---------- database-level permissions ----------
GRANT USAGE ON SCHEMA vault TO ebl_admin, ebl_viewer;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  vault.categories, vault.brands, vault.accounts, vault.account_fields, vault.account_links,
  vault.updates, vault.notifications, vault.favorites, vault.recents TO ebl_admin;
GRANT SELECT, UPDATE ON vault.settings TO ebl_admin;
GRANT SELECT, INSERT ON vault.audit_log TO ebl_admin;          -- append-only, even for admin
GRANT USAGE ON SEQUENCE vault.audit_log_id_seq TO ebl_admin, ebl_viewer;

GRANT SELECT ON
  vault.settings, vault.categories, vault.brands, vault.accounts, vault.account_fields,
  vault.account_links, vault.updates, vault.notifications TO ebl_viewer;
GRANT SELECT, INSERT, UPDATE, DELETE ON vault.favorites, vault.recents TO ebl_viewer;
GRANT INSERT ON vault.audit_log TO ebl_viewer;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['brands','accounts','account_fields','account_links','updates','notifications'] LOOP
    EXECUTE format('ALTER TABLE vault.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY admin_all ON vault.%I TO ebl_admin USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;

CREATE POLICY viewer_read ON vault.brands FOR SELECT TO ebl_viewer
  USING (archived_at IS NULL AND NOT hidden_from_viewers);
-- sub-queries below are themselves filtered by the policies above them
CREATE POLICY viewer_read ON vault.accounts FOR SELECT TO ebl_viewer
  USING (archived_at IS NULL AND NOT hidden_from_viewers
         AND (brand_id IS NULL OR EXISTS (SELECT 1 FROM vault.brands b WHERE b.id = brand_id)));
CREATE POLICY viewer_read ON vault.account_fields FOR SELECT TO ebl_viewer
  USING (viewer_visible AND EXISTS (SELECT 1 FROM vault.accounts a WHERE a.id = account_id));
CREATE POLICY viewer_read ON vault.account_links FOR SELECT TO ebl_viewer
  USING (EXISTS (SELECT 1 FROM vault.accounts a WHERE a.id = from_id)
     AND EXISTS (SELECT 1 FROM vault.accounts a WHERE a.id = to_id));
CREATE POLICY viewer_read ON vault.updates FOR SELECT TO ebl_viewer
  USING (published AND NOT restricted
     AND (account_id IS NULL OR EXISTS (SELECT 1 FROM vault.accounts a WHERE a.id = account_id))
     AND (brand_id IS NULL OR EXISTS (SELECT 1 FROM vault.brands b WHERE b.id = brand_id)));
CREATE POLICY viewer_read ON vault.notifications FOR SELECT TO ebl_viewer
  USING (NOT admin_only
     AND (account_id IS NULL OR EXISTS (SELECT 1 FROM vault.accounts a WHERE a.id = account_id))
     AND (update_id IS NULL OR EXISTS (SELECT 1 FROM vault.updates u WHERE u.id = update_id)));
