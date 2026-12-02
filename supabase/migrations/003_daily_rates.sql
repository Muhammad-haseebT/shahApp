-- Phase 4.1 — Today's rate (daily_rates)
-- One row per business per calendar date; the rate in effect for a date is the
-- latest row with rate_date <= that date. Idempotent, soft-delete only, RLS on.

CREATE TABLE IF NOT EXISTS public.daily_rates (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  rate_date text NOT NULL,
  sale_rate_tray bigint NOT NULL DEFAULT 0,
  sale_rate_piece bigint NOT NULL DEFAULT 0,
  purchase_rate_tray bigint NOT NULL DEFAULT 0,
  purchase_rate_piece bigint NOT NULL DEFAULT 0,
  UNIQUE (business_id, rate_date)
);

-- Index for sync pull cursor and for "rate in effect on <date>" lookups
CREATE INDEX IF NOT EXISTS idx_daily_rates_sync ON public.daily_rates(business_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_daily_rates_date ON public.daily_rates(business_id, rate_date);

-- server_updated_at trigger + RLS (same shape as the 15 domain tables in 001)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_daily_rates_server_updated_at') THEN
    CREATE TRIGGER trg_daily_rates_server_updated_at
      BEFORE INSERT OR UPDATE ON public.daily_rates
      FOR EACH ROW EXECUTE FUNCTION public.set_server_updated_at();
  END IF;

  ALTER TABLE public.daily_rates ENABLE ROW LEVEL SECURITY;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'daily_rates' AND policyname = 'daily_rates_select_member') THEN
    CREATE POLICY daily_rates_select_member ON public.daily_rates FOR SELECT
      USING (public.is_business_member(business_id));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'daily_rates' AND policyname = 'daily_rates_insert_member') THEN
    CREATE POLICY daily_rates_insert_member ON public.daily_rates FOR INSERT
      WITH CHECK (public.is_business_member(business_id));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'daily_rates' AND policyname = 'daily_rates_update_member') THEN
    CREATE POLICY daily_rates_update_member ON public.daily_rates FOR UPDATE
      USING (public.is_business_member(business_id))
      WITH CHECK (public.is_business_member(business_id));
  END IF;
END $$;

-- No DELETE policy: soft delete only, same as every other domain table.
