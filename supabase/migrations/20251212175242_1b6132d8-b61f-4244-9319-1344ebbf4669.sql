-- Add instance_url column to store the UAZAPI instance URL
ALTER TABLE public.instances ADD COLUMN instance_url text;

-- Update column comment
COMMENT ON COLUMN public.instances.instance_url IS 'UAZAPI instance base URL (e.g., https://zyloia.uazapi.com)';