CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY, email text UNIQUE NOT NULL, name text NOT NULL,
  password_hash text NOT NULL, role text NOT NULL CHECK (role IN ('admin','fan'))
);
CREATE TABLE IF NOT EXISTS matches (
  id text PRIMARY KEY, state jsonb NOT NULL, next_due_at bigint NOT NULL
);
-- Store the minimum per-delivery data needed to reconstruct the public event.
-- A null line is the durable commentary queue. No join or duplicate JSON blob.
CREATE TABLE IF NOT EXISTS balls (
  match_id text REFERENCES matches, seq integer NOT NULL, cycle integer NOT NULL,
  innings smallint NOT NULL, over_no smallint NOT NULL, batter smallint NOT NULL,
  bat_runs smallint NOT NULL, extra text, wicket boolean NOT NULL,
  runs smallint NOT NULL, wickets smallint NOT NULL, legal_balls smallint NOT NULL,
  striker smallint NOT NULL, partner smallint NOT NULL, free_hit boolean NOT NULL,
  first_runs smallint, first_wickets smallint, first_legal smallint,
  created_ms bigint NOT NULL, line text, source text,
  attempts integer NOT NULL DEFAULT 0, retry_at bigint NOT NULL DEFAULT 0,
  PRIMARY KEY(match_id,seq)
) WITH (fillfactor=75);
CREATE INDEX IF NOT EXISTS cycle_balls ON balls(match_id,cycle,seq);
CREATE INDEX IF NOT EXISTS pending_lines ON balls(match_id,seq) WHERE line IS NULL;
CREATE TABLE IF NOT EXISTS predictions (
  match_id text REFERENCES matches, cycle integer, innings smallint, over_no smallint,
  user_id uuid REFERENCES users, bucket text NOT NULL CHECK (bucket IN ('0-5','6-10','11+')),
  points smallint CHECK (points IN (0,3,10)), void boolean DEFAULT false NOT NULL,
  PRIMARY KEY(match_id,cycle,innings,over_no,user_id)
);
CREATE INDEX IF NOT EXISTS fan_picks ON predictions(user_id,match_id,cycle DESC);
CREATE TABLE IF NOT EXISTS chat (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches, user_id uuid NOT NULL REFERENCES users,
  body text NOT NULL, created_ms bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS chat_history ON chat(match_id,id DESC);
