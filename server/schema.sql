CREATE TABLE IF NOT EXISTS studios (
  id uuid PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  branding jsonb NOT NULL,
  catalog jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  logo bytea,
  demo boolean NOT NULL DEFAULT false,
  telegram_enabled boolean NOT NULL DEFAULT false,
  telegram_chat text,
  telegram_token text
);
CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY,
  studio_id uuid REFERENCES studios(id),
  email text NOT NULL UNIQUE,
  password text NOT NULL,
  role text NOT NULL CHECK (role IN ($$owner$$, $$admin$$)),
  CHECK ((role = $$admin$$) = (studio_id IS NULL))
);
CREATE TABLE IF NOT EXISTS sessions (
  token text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS limits (
  key text PRIMARY KEY,
  expires timestamptz NOT NULL,
  hits integer NOT NULL
);
CREATE TABLE IF NOT EXISTS applications (
  id uuid PRIMARY KEY,
  studio_id uuid NOT NULL REFERENCES studios(id),
  request_key uuid NOT NULL,
  status text NOT NULL DEFAULT $$new$$ CHECK (status IN ($$new$$, $$contacted$$, $$confirmed$$, $$completed$$, $$cancelled$$)),
  customer jsonb NOT NULL,
  selection jsonb NOT NULL,
  quote jsonb NOT NULL,
  attachments uuid[] NOT NULL,
  consent jsonb NOT NULL,
  tariff_revision integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  confirmed_total integer,
  confirmed_date date,
  UNIQUE (studio_id, request_key)
);
CREATE INDEX IF NOT EXISTS applications_studio_created ON applications (studio_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS applications_studio_expiry ON applications (studio_id, expires_at);
ALTER TABLE applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE applications FORCE ROW LEVEL SECURITY;
DO $$ BEGIN
  CREATE POLICY studio_scope ON applications USING (studio_id::text = current_setting('app.studio_id', true));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS telegram_jobs (
  id uuid PRIMARY KEY,
  studio_id uuid NOT NULL REFERENCES studios(id),
  status text NOT NULL DEFAULT $$pending$$,
  attempts integer NOT NULL DEFAULT 0,
  next_at timestamptz NOT NULL DEFAULT now(),
  lease uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS telegram_jobs_ready ON telegram_jobs (next_at) WHERE status = $$pending$$;
CREATE TABLE IF NOT EXISTS object_gc (
  key text PRIMARY KEY,
  next_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS application_photos (
  key text PRIMARY KEY,
  jpeg bytea NOT NULL
);
ALTER TABLE telegram_jobs ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT $$booking$$ CHECK (kind IN ($$booking$$, $$test$$));
