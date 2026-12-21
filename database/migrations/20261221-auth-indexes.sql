-- Apply once with psql as the schema owner, outside a transaction.
\set ON_ERROR_STOP on

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_session_user_id ON session (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_session_expires_at ON session (expires_at);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_account_user_id ON account (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_verification_identifier ON verification (identifier);
