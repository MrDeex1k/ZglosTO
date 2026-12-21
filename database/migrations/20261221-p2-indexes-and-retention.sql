-- Apply to existing databases as the database owner outside a transaction block.
DROP INDEX CONCURRENTLY IF EXISTS public.idx_incydenty_reporter_user_id;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_incydenty_service_key;
DROP INDEX CONCURRENTLY IF EXISTS public.idx_incident_images_incident_id;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_incydenty_anonymous_email
  ON public.incydenty (mail_zglaszajacego)
  WHERE reporter_user_id IS NULL;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_incydenty_service_status_page_order
  ON public.incydenty (service_key, status_incydentu, data_zgloszenia DESC, godzina_zgloszenia DESC, id_zgloszenia DESC);

ALTER TABLE public.incident_creation_receipts
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_incident_creation_receipts_created_at
  ON public.incident_creation_receipts (created_at);

CREATE OR REPLACE FUNCTION public.cleanup_expired_runtime_records() RETURNS void AS $$
BEGIN
  DELETE FROM public.session WHERE expires_at < CURRENT_TIMESTAMP - INTERVAL '1 day';
  DELETE FROM public.verification WHERE expires_at < CURRENT_TIMESTAMP - INTERVAL '1 day';
  DELETE FROM public.outbox_events
  WHERE status IN ('published', 'discarded')
    AND updated_at < CURRENT_TIMESTAMP - INTERVAL '14 days';
  DELETE FROM public.consumed_messages
  WHERE consumed_at < CURRENT_TIMESTAMP - INTERVAL '30 days';
  DELETE FROM public.incident_creation_receipts
  WHERE created_at < CURRENT_TIMESTAMP - INTERVAL '30 days';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog;

REVOKE ALL ON FUNCTION public.cleanup_expired_runtime_records() FROM PUBLIC;

SELECT cron.schedule('zglosto-daily-retention-cleanup', '0 4 * * *', 'SELECT public.cleanup_expired_runtime_records();');
