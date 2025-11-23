-- Fix profiles and instances schema to follow Supabase best practices

-- Step 1: Drop the foreign key constraint from instances
ALTER TABLE public.instances DROP CONSTRAINT IF EXISTS instances_user_id_fkey;

-- Step 2: Create a temporary table to store instance data
CREATE TEMPORARY TABLE temp_instances AS SELECT * FROM public.instances;

-- Step 3: Drop and recreate profiles table with correct schema
DROP TABLE IF EXISTS public.profiles CASCADE;

CREATE TABLE public.profiles (
  id uuid NOT NULL PRIMARY KEY,
  full_name text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Recreate policies
CREATE POLICY "Users can view their own profile" 
  ON public.profiles 
  FOR SELECT 
  USING (auth.uid() = id);

CREATE POLICY "Users can update their own profile" 
  ON public.profiles 
  FOR UPDATE 
  USING (auth.uid() = id);

CREATE POLICY "Admins can view all profiles" 
  ON public.profiles 
  FOR SELECT 
  USING (has_role(auth.uid(), 'admin'::app_role));

-- Step 4: Update the trigger function to use id instead of user_id
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (id, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email)
  );
  
  -- Assign 'client' role by default
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'client')
  ON CONFLICT (user_id) DO NOTHING;
  
  RETURN NEW;
END;
$function$;

-- Step 5: Recreate instances table with correct foreign key
DROP TABLE IF EXISTS public.instances CASCADE;

CREATE TABLE public.instances (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  instance_name text NOT NULL,
  instance_number text,
  token text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.instances ENABLE ROW LEVEL SECURITY;

-- Recreate policies
CREATE POLICY "Users can view their own instances" 
  ON public.instances 
  FOR SELECT 
  USING ((auth.uid() = user_id) OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Users can insert their own instances" 
  ON public.instances 
  FOR INSERT 
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own instances" 
  ON public.instances 
  FOR UPDATE 
  USING ((auth.uid() = user_id) OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Users can delete their own instances" 
  ON public.instances 
  FOR DELETE 
  USING ((auth.uid() = user_id) OR has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins can do everything on instances" 
  ON public.instances 
  FOR ALL 
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Step 6: Add trigger for updated_at
CREATE TRIGGER update_instances_updated_at
  BEFORE UPDATE ON public.instances
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Step 7: Restore instance data (only if matching profiles exist)
INSERT INTO public.instances (id, user_id, instance_name, instance_number, token, created_at, updated_at)
SELECT t.id, t.user_id, t.instance_name, t.instance_number, t.token, t.created_at, t.updated_at
FROM temp_instances t
WHERE EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = t.user_id);