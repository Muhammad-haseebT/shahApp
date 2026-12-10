-- Add nullable initial_paid (same numeric type as paid_amount: bigint, NO DEFAULT)
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS initial_paid bigint;
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS initial_paid bigint;
