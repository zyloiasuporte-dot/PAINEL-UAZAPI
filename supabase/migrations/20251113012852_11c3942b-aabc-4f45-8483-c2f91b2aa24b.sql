-- Bootstrap: Promote first user to admin if no admin exists
DO $$
BEGIN
  -- Only run if there are no admins
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'admin') THEN
    -- Promote the first registered user to admin
    INSERT INTO public.user_roles (user_id, role)
    SELECT user_id, 'admin'::app_role
    FROM public.user_roles
    ORDER BY created_at ASC
    LIMIT 1
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
END;
$$;