-- S1: Additive & Idempotent Sync Alignment Migration
BEGIN;

ALTER TABLE IF EXISTS public.products
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS server_updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE IF EXISTS public.sales
  ADD COLUMN IF NOT EXISTS discount_amount integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS server_updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE IF EXISTS public.estimates
  ADD COLUMN IF NOT EXISTS discount_amount integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS server_updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE IF EXISTS public.sale_items
  ADD COLUMN IF NOT EXISTS standard_rate integer NULL,
  ADD COLUMN IF NOT EXISTS pack_size integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS quantity_base integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS server_updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE IF EXISTS public.estimate_items
  ADD COLUMN IF NOT EXISTS standard_rate integer NULL,
  ADD COLUMN IF NOT EXISTS pack_size integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS quantity_base integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS server_updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE IF EXISTS public.purchase_items
  ADD COLUMN IF NOT EXISTS pack_size integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS quantity_base integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS server_updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE IF EXISTS public.daily_rates
  ADD COLUMN IF NOT EXISTS product_id uuid NULL,
  ADD COLUMN IF NOT EXISTS unit text NULL,
  ADD COLUMN IF NOT EXISTS kind text NULL,
  ADD COLUMN IF NOT EXISTS rate integer NULL,
  ADD COLUMN IF NOT EXISTS server_updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS public.app_settings (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL,
  key text NOT NULL,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by text NOT NULL DEFAULT 'system',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

COMMIT;
