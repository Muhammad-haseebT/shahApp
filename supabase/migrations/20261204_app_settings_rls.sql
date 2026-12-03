-- Add RLS policies for public.app_settings (same shape as daily_rates and other domain tables).
DO $$
BEGIN
  ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'app_settings' AND policyname = 'app_settings_select_member') THEN
    CREATE POLICY app_settings_select_member ON public.app_settings FOR SELECT
      USING (public.is_business_member(business_id));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'app_settings' AND policyname = 'app_settings_insert_member') THEN
    CREATE POLICY app_settings_insert_member ON public.app_settings FOR INSERT
      WITH CHECK (public.is_business_member(business_id));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'app_settings' AND policyname = 'app_settings_update_member') THEN
    CREATE POLICY app_settings_update_member ON public.app_settings FOR UPDATE
      USING (public.is_business_member(business_id))
      WITH CHECK (public.is_business_member(business_id));
  END IF;
END $$;
