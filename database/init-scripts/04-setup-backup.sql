CREATE EXTENSION IF NOT EXISTS pg_cron;

GRANT USAGE ON SCHEMA cron TO CURRENT_USER;

CREATE OR REPLACE FUNCTION perform_full_backup() RETURNS void AS $$
BEGIN
    COPY (SELECT '') TO PROGRAM '/usr/local/bin/run_pgbackrest_backup.sh full';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog;

CREATE OR REPLACE FUNCTION perform_differential_backup() RETURNS void AS $$
BEGIN
    COPY (SELECT '') TO PROGRAM '/usr/local/bin/run_pgbackrest_backup.sh diff';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog;

REVOKE ALL ON FUNCTION perform_full_backup() FROM PUBLIC;
REVOKE ALL ON FUNCTION perform_differential_backup() FROM PUBLIC;

CREATE INDEX IF NOT EXISTS idx_verification_expires_at ON public.verification (expires_at);
CREATE INDEX IF NOT EXISTS idx_consumed_messages_retention ON public.consumed_messages (consumed_at);
CREATE INDEX IF NOT EXISTS idx_outbox_retention ON public.outbox_events (updated_at)
    WHERE status IN ('published', 'discarded');

-- Bound work per cron transaction. Physical row identifiers are used only within one statement.
CREATE OR REPLACE FUNCTION cleanup_expired_runtime_records() RETURNS void AS $$
BEGIN
    DELETE FROM public.session WHERE ctid IN (
        SELECT ctid FROM public.session
        WHERE expires_at < CURRENT_TIMESTAMP - INTERVAL '1 day'
        ORDER BY expires_at LIMIT 5000 FOR UPDATE SKIP LOCKED
    );
    DELETE FROM public.verification WHERE ctid IN (
        SELECT ctid FROM public.verification
        WHERE expires_at < CURRENT_TIMESTAMP - INTERVAL '1 day'
        ORDER BY expires_at LIMIT 5000 FOR UPDATE SKIP LOCKED
    );
    DELETE FROM public.outbox_events WHERE ctid IN (
        SELECT ctid FROM public.outbox_events
        WHERE status IN ('published', 'discarded') AND updated_at < CURRENT_TIMESTAMP - INTERVAL '14 days'
        ORDER BY updated_at LIMIT 5000 FOR UPDATE SKIP LOCKED
    );
    DELETE FROM public.consumed_messages WHERE ctid IN (
        SELECT ctid FROM public.consumed_messages
        WHERE consumed_at < CURRENT_TIMESTAMP - INTERVAL '30 days'
        ORDER BY consumed_at LIMIT 5000 FOR UPDATE SKIP LOCKED
    );
    DELETE FROM public.incident_creation_receipts WHERE ctid IN (
        SELECT ctid FROM public.incident_creation_receipts
        WHERE created_at < CURRENT_TIMESTAMP - INTERVAL '30 days'
        ORDER BY created_at LIMIT 5000 FOR UPDATE SKIP LOCKED
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog;

REVOKE ALL ON FUNCTION cleanup_expired_runtime_records() FROM PUBLIC;

SELECT cron.schedule('pgbackrest-daily-differential', '0 3 * * *', 'SELECT perform_differential_backup();');
SELECT cron.schedule('pgbackrest-weekly-full', '0 2 * * 0', 'SELECT perform_full_backup();');
SELECT cron.schedule('zglosto-retention-cleanup', '*/5 * * * *', 'SELECT cleanup_expired_runtime_records();');
