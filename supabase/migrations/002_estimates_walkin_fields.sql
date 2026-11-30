-- Add walk-in customer phone and address columns to estimates
ALTER TABLE public.estimates
  ADD COLUMN IF NOT EXISTS customer_phone text NOT NULL DEFAULT '';

ALTER TABLE public.estimates
  ADD COLUMN IF NOT EXISTS customer_address text NOT NULL DEFAULT '';
