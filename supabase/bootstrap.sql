-- Run this once in the Supabase SQL Editor after creating your Auth user
-- (Authentication -> Users -> Add user).
-- Replace <YOUR_AUTH_USER_UID> with the UUID of your Supabase Auth user.

DO $$
DECLARE
  v_user_id uuid := '<YOUR_AUTH_USER_UID>';
  v_biz_name text := 'Kazmi Eggs Traders';
  v_biz_id uuid := gen_random_uuid();
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.business_members
    WHERE user_id = v_user_id AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'User % already belongs to a business. Refusing to run bootstrap twice.', v_user_id;
  END IF;

  INSERT INTO public.businesses (
    id, name, name_urdu, owner_name, phone_1, phone_2, address
  )
  VALUES (
    v_biz_id,
    v_biz_name,
    'کاظمی ایگز ٹریڈرز',
    'Syed Asghar Ali Kazmi',
    '03481512963',
    '03005207035',
    'Near Butt Restaurant, Mureed, Main Talagang Road, Chakwal'
  );

  INSERT INTO public.business_members (business_id, user_id, role)
  VALUES (v_biz_id, v_user_id, 'owner');

  RAISE NOTICE 'Created business % and linked owner %', v_biz_id, v_user_id;
END $$;
