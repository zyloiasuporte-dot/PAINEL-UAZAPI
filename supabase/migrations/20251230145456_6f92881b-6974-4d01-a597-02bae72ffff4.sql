-- Create contact_labels table for storing label assignments
CREATE TABLE public.contact_labels (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  instance_id UUID NOT NULL REFERENCES public.instances(id) ON DELETE CASCADE,
  phone_number TEXT NOT NULL,
  label_id TEXT NOT NULL,
  label_name TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(instance_id, phone_number, label_id)
);

-- Enable Row Level Security
ALTER TABLE public.contact_labels ENABLE ROW LEVEL SECURITY;

-- Create RLS policies
CREATE POLICY "Users can view labels of their own instances"
ON public.contact_labels
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.instances
    WHERE instances.id = contact_labels.instance_id
    AND (instances.user_id = auth.uid() OR has_role(auth.uid(), 'admin'))
  )
);

CREATE POLICY "Users can insert labels for their own instances"
ON public.contact_labels
FOR INSERT
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.instances
    WHERE instances.id = contact_labels.instance_id
    AND (instances.user_id = auth.uid() OR has_role(auth.uid(), 'admin'))
  )
);

CREATE POLICY "Users can update labels of their own instances"
ON public.contact_labels
FOR UPDATE
USING (
  EXISTS (
    SELECT 1 FROM public.instances
    WHERE instances.id = contact_labels.instance_id
    AND (instances.user_id = auth.uid() OR has_role(auth.uid(), 'admin'))
  )
);

CREATE POLICY "Users can delete labels of their own instances"
ON public.contact_labels
FOR DELETE
USING (
  EXISTS (
    SELECT 1 FROM public.instances
    WHERE instances.id = contact_labels.instance_id
    AND (instances.user_id = auth.uid() OR has_role(auth.uid(), 'admin'))
  )
);

-- Add trigger for updated_at
CREATE TRIGGER update_contact_labels_updated_at
BEFORE UPDATE ON public.contact_labels
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Enable realtime for contact_labels
ALTER PUBLICATION supabase_realtime ADD TABLE public.contact_labels;