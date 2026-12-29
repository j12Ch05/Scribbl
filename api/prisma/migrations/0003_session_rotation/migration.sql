ALTER TABLE sessions
  ADD COLUMN s_prev_refresh_hash bytea,
  ADD COLUMN s_rotated_at timestamptz;

CREATE INDEX sessions_prev_refresh_idx ON sessions (s_prev_refresh_hash);