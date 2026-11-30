-- Kazmi Eggs Traders — Initial Supabase Schema (Idempotent, Soft-Delete Only)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Trigger function for server_updated_at (pull cursor)
CREATE OR REPLACE FUNCTION public.set_server_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.server_updated_at := now();
  RETURN NEW;
END;
$$;

-- 2. Businesses & Membership
CREATE TABLE IF NOT EXISTS public.businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  name_urdu text NOT NULL DEFAULT '',
  owner_name text NOT NULL DEFAULT '',
  phone_1 text NOT NULL DEFAULT '',
  phone_2 text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE TABLE IF NOT EXISTS public.business_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  user_id uuid NOT NULL REFERENCES auth.users(id),
  role text NOT NULL DEFAULT 'owner',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  UNIQUE (business_id, user_id)
);

-- Helper function for RLS: check if current auth user belongs to business_id
CREATE OR REPLACE FUNCTION public.is_business_member(target_business_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.business_members bm
    WHERE bm.business_id = target_business_id
      AND bm.user_id = auth.uid()
      AND bm.deleted_at IS NULL
  );
$$;

-- 3. Domain Tables (mirroring Dexie snake_case schema)
CREATE TABLE IF NOT EXISTS public.roles (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  name text NOT NULL,
  permissions jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  name text NOT NULL,
  phone_or_email text NOT NULL DEFAULT '',
  role_id uuid NULL,
  business_name text NOT NULL DEFAULT '',
  business_type text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.products (
  id text PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  name text NOT NULL,
  sku text NOT NULL DEFAULT '',
  unit text NOT NULL DEFAULT 'pcs',
  default_sale_rate bigint NOT NULL DEFAULT 0,
  default_purchase_rate bigint NOT NULL DEFAULT 0,
  reorder_level bigint NOT NULL DEFAULT 0,
  note text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  product_id text NOT NULL,
  type text NOT NULL,
  quantity bigint NOT NULL,
  reason text NOT NULL,
  reference_id uuid NULL,
  reference_type text NULL,
  party_name text NOT NULL DEFAULT '',
  movement_date text NOT NULL,
  note text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  name text NOT NULL,
  phone text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  opening_balance bigint NOT NULL DEFAULT 0,
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS public.suppliers (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  name text NOT NULL,
  phone text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  opening_balance bigint NOT NULL DEFAULT 0,
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS public.sales (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  bill_no text NOT NULL,
  customer_id uuid NOT NULL,
  customer_name text NOT NULL,
  bill_date text NOT NULL,
  due_date text NOT NULL,
  total_amount bigint NOT NULL DEFAULT 0,
  paid_amount bigint NOT NULL DEFAULT 0,
  balance_amount bigint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'unpaid',
  notes text NOT NULL DEFAULT '',
  UNIQUE (business_id, bill_no)
);

CREATE TABLE IF NOT EXISTS public.sale_items (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  sale_id uuid NOT NULL REFERENCES public.sales(id),
  product_id text NOT NULL,
  product_name text NOT NULL,
  unit text NOT NULL,
  quantity bigint NOT NULL,
  pack_size bigint NULL,
  quantity_base bigint NULL,
  rate bigint NOT NULL,
  line_total bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS public.purchases (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  bill_no text NOT NULL,
  supplier_id uuid NOT NULL,
  supplier_name text NOT NULL,
  bill_date text NOT NULL,
  total_amount bigint NOT NULL DEFAULT 0,
  paid_amount bigint NOT NULL DEFAULT 0,
  balance_amount bigint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'unpaid',
  notes text NOT NULL DEFAULT '',
  UNIQUE (business_id, bill_no)
);

CREATE TABLE IF NOT EXISTS public.purchase_items (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  purchase_id uuid NOT NULL REFERENCES public.purchases(id),
  product_id text NOT NULL,
  product_name text NOT NULL,
  unit text NOT NULL,
  quantity bigint NOT NULL,
  pack_size bigint NULL,
  quantity_base bigint NULL,
  rate bigint NOT NULL,
  line_total bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS public.estimates (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  estimate_no text NOT NULL,
  customer_id uuid NULL,
  customer_name text NOT NULL,
  estimate_date text NOT NULL,
  valid_until text NOT NULL,
  total_amount bigint NOT NULL DEFAULT 0,
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'open',
  converted_sale_id uuid NULL,
  UNIQUE (business_id, estimate_no)
);

CREATE TABLE IF NOT EXISTS public.estimate_items (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  estimate_id uuid NOT NULL REFERENCES public.estimates(id),
  product_id text NOT NULL,
  product_name text NOT NULL,
  unit text NOT NULL,
  quantity bigint NOT NULL,
  pack_size bigint NULL,
  quantity_base bigint NULL,
  rate bigint NOT NULL,
  line_total bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  party_type text NOT NULL,
  party_id uuid NOT NULL,
  party_name text NOT NULL,
  direction text NOT NULL,
  amount bigint NOT NULL,
  payment_date text NOT NULL,
  method text NOT NULL,
  reference_bill_id uuid NULL,
  note text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.expenses (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  category text NOT NULL,
  amount bigint NOT NULL,
  expense_date text NOT NULL,
  note text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.counters (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  server_updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  key text NOT NULL,
  prefix text NOT NULL,
  next_seq bigint NOT NULL DEFAULT 1,
  UNIQUE (business_id, key)
);

-- 4. Indexes for sync pull (business_id, server_updated_at) & common lookups
CREATE INDEX IF NOT EXISTS idx_businesses_server_updated ON public.businesses(id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_business_members_lookup ON public.business_members(business_id, user_id);
CREATE INDEX IF NOT EXISTS idx_roles_sync ON public.roles(business_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_users_sync ON public.users(business_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_products_sync ON public.products(business_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_stock_movements_sync ON public.stock_movements(business_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_stock_movements_prod ON public.stock_movements(business_id, product_id);
CREATE INDEX IF NOT EXISTS idx_customers_sync ON public.customers(business_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_suppliers_sync ON public.suppliers(business_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_sales_sync ON public.sales(business_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_sales_date ON public.sales(business_id, bill_date);
CREATE INDEX IF NOT EXISTS idx_sales_customer ON public.sales(business_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_sync ON public.sale_items(business_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON public.sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_purchases_sync ON public.purchases(business_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_purchases_date ON public.purchases(business_id, bill_date);
CREATE INDEX IF NOT EXISTS idx_purchase_items_sync ON public.purchase_items(business_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase ON public.purchase_items(purchase_id);
CREATE INDEX IF NOT EXISTS idx_estimates_sync ON public.estimates(business_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_estimate_items_sync ON public.estimate_items(business_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_payments_sync ON public.payments(business_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_payments_party ON public.payments(business_id, party_id);
CREATE INDEX IF NOT EXISTS idx_expenses_sync ON public.expenses(business_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON public.expenses(business_id, expense_date);
CREATE INDEX IF NOT EXISTS idx_counters_sync ON public.counters(business_id, server_updated_at);

-- 5. Triggers for server_updated_at & RLS policies (NO DELETE policy — soft delete only)
DO $$
DECLARE
  tbl text;
  domain_tables text[] := ARRAY[
    'roles', 'users', 'products', 'stock_movements',
    'customers', 'suppliers', 'sales', 'sale_items',
    'purchases', 'purchase_items', 'estimates', 'estimate_items',
    'payments', 'expenses', 'counters'
  ];
BEGIN
  -- Triggers & RLS on businesses
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_businesses_server_updated_at') THEN
    CREATE TRIGGER trg_businesses_server_updated_at
      BEFORE INSERT OR UPDATE ON public.businesses
      FOR EACH ROW EXECUTE FUNCTION public.set_server_updated_at();
  END IF;
  ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'businesses' AND policyname = 'businesses_select_member') THEN
    CREATE POLICY businesses_select_member ON public.businesses FOR SELECT
      USING (public.is_business_member(id));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'businesses' AND policyname = 'businesses_update_member') THEN
    CREATE POLICY businesses_update_member ON public.businesses FOR UPDATE
      USING (public.is_business_member(id))
      WITH CHECK (public.is_business_member(id));
  END IF;

  -- Triggers & RLS on business_members
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_business_members_server_updated_at') THEN
    CREATE TRIGGER trg_business_members_server_updated_at
      BEFORE INSERT OR UPDATE ON public.business_members
      FOR EACH ROW EXECUTE FUNCTION public.set_server_updated_at();
  END IF;
  ALTER TABLE public.business_members ENABLE ROW LEVEL SECURITY;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'business_members' AND policyname = 'business_members_select_own') THEN
    CREATE POLICY business_members_select_own ON public.business_members FOR SELECT
      USING (user_id = auth.uid() AND deleted_at IS NULL);
  END IF;

  -- Triggers & RLS on all 15 domain tables
  FOREACH tbl IN ARRAY domain_tables LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_' || tbl || '_server_updated_at') THEN
      EXECUTE format(
        'CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_server_updated_at();',
        'trg_' || tbl || '_server_updated_at', tbl
      );
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl AND policyname = tbl || '_select_member') THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT USING (public.is_business_member(business_id));',
        tbl || '_select_member', tbl
      );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl AND policyname = tbl || '_insert_member') THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (public.is_business_member(business_id));',
        tbl || '_insert_member', tbl
      );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl AND policyname = tbl || '_update_member') THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR UPDATE USING (public.is_business_member(business_id)) WITH CHECK (public.is_business_member(business_id));',
        tbl || '_update_member', tbl
      );
    END IF;
  END LOOP;
END $$;

-- 6. Bootstrap snippet (run manually in Supabase SQL Editor after creating your auth user):
-- DO $$
-- DECLARE
--   v_user_id uuid := '<YOUR_AUTH_USER_UUID>';
--   v_biz_id uuid := gen_random_uuid();
-- BEGIN
--   INSERT INTO public.businesses (id, name, name_urdu, owner_name, phone_1, phone_2, address)
--   VALUES (
--     v_biz_id,
--     'Kazmi Eggs Traders',
--     'کاظمی ایگز ٹریڈرز',
--     'Syed Asghar Ali Kazmi',
--     '03481512963',
--     '03005207035',
--     'Near Butt Restaurant, Mureed, Main Talagang Road, Chakwal'
--   );
--   INSERT INTO public.business_members (business_id, user_id, role)
--   VALUES (v_biz_id, v_user_id, 'owner');
-- END $$;
