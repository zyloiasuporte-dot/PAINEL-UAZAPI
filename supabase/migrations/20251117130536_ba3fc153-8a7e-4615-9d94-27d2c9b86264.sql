-- Add instance_number and token columns to instances table
ALTER TABLE public.instances 
ADD COLUMN IF NOT EXISTS instance_number TEXT,
ADD COLUMN IF NOT EXISTS token TEXT;