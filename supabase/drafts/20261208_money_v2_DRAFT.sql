-- DRAFT - DO NOT APPLY UNTIL REVIEWED
-- Step 1d: V2 money columns & app_settings duplicate cleanup

-- (1) Add nullable initial_paid to sales and purchases (no default)
-- DRAFT - DO NOT APPLY UNTIL REVIEWED
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS initial_paid integer;
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS initial_paid integer;

-- (2) Inspect duplicate active (business_id, key) rows in app_settings
-- DRAFT - DO NOT APPLY UNTIL REVIEWED
SELECT business_id, key, COUNT(*) AS row_count
FROM public.app_settings
WHERE deleted_at IS NULL
GROUP BY business_id, key
HAVING COUNT(*) > 1;

-- (3) apply only after duplicates are merged on the server
-- DRAFT - DO NOT APPLY UNTIL REVIEWED
-- CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS idx_app_settings_business_key_active ON public.app_settings (business_id, key) WHERE deleted_at IS NULL;
