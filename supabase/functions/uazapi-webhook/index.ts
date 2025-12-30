import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const payload = await req.json();
    console.log('UAZAPI Webhook received:', JSON.stringify(payload, null, 2));

    const event = payload.event;
    const instanceName = payload.instance;
    
    // Find the instance by name in our database
    const { data: instance, error: instanceError } = await supabase
      .from('instances')
      .select('id, instance_url, token')
      .eq('instance_name', instanceName)
      .maybeSingle();

    if (instanceError) {
      console.error('Error finding instance:', instanceError);
      return new Response(
        JSON.stringify({ error: 'Failed to find instance' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!instance) {
      console.log('Instance not found in database:', instanceName);
      return new Response(
        JSON.stringify({ error: 'Instance not found', instanceName }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Handle label events
    if (event === 'labels.chat.added' || event === 'label.association') {
      // Label was added to a chat/contact
      const data = payload.data;
      const phoneNumber = data.chatId || data.remoteJid || data.phone;
      const labelId = data.labelId || data.id;
      const labelName = data.labelName || data.name || `Label ${labelId}`;

      if (!phoneNumber || !labelId) {
        console.log('Missing phone or labelId in webhook data:', data);
        return new Response(
          JSON.stringify({ error: 'Missing required data' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Clean phone number (remove @s.whatsapp.net if present)
      const cleanPhone = phoneNumber.replace('@s.whatsapp.net', '').replace('@c.us', '');

      // Upsert the label assignment
      const { error: upsertError } = await supabase
        .from('contact_labels')
        .upsert({
          instance_id: instance.id,
          phone_number: cleanPhone,
          label_id: String(labelId),
          label_name: labelName,
          updated_at: new Date().toISOString(),
        }, {
          onConflict: 'instance_id,phone_number,label_id'
        });

      if (upsertError) {
        console.error('Error upserting label:', upsertError);
        return new Response(
          JSON.stringify({ error: 'Failed to save label' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      console.log('Label added:', { instanceName, cleanPhone, labelId, labelName });
      return new Response(
        JSON.stringify({ success: true, action: 'label_added' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (event === 'labels.chat.removed' || event === 'label.disassociation') {
      // Label was removed from a chat/contact
      const data = payload.data;
      const phoneNumber = data.chatId || data.remoteJid || data.phone;
      const labelId = data.labelId || data.id;

      if (!phoneNumber || !labelId) {
        console.log('Missing phone or labelId in webhook data:', data);
        return new Response(
          JSON.stringify({ error: 'Missing required data' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Clean phone number
      const cleanPhone = phoneNumber.replace('@s.whatsapp.net', '').replace('@c.us', '');

      // Delete the label assignment
      const { error: deleteError } = await supabase
        .from('contact_labels')
        .delete()
        .eq('instance_id', instance.id)
        .eq('phone_number', cleanPhone)
        .eq('label_id', String(labelId));

      if (deleteError) {
        console.error('Error deleting label:', deleteError);
        return new Response(
          JSON.stringify({ error: 'Failed to remove label' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      console.log('Label removed:', { instanceName, cleanPhone, labelId });
      return new Response(
        JSON.stringify({ success: true, action: 'label_removed' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Handle label edit events (label name changed)
    if (event === 'labels.edit' || event === 'label.edit') {
      const data = payload.data;
      const labelId = data.labelId || data.id;
      const newLabelName = data.labelName || data.name;

      if (!labelId || !newLabelName) {
        return new Response(
          JSON.stringify({ error: 'Missing labelId or labelName' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Update all records with this label
      const { error: updateError } = await supabase
        .from('contact_labels')
        .update({ 
          label_name: newLabelName,
          updated_at: new Date().toISOString() 
        })
        .eq('instance_id', instance.id)
        .eq('label_id', String(labelId));

      if (updateError) {
        console.error('Error updating label name:', updateError);
        return new Response(
          JSON.stringify({ error: 'Failed to update label name' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      console.log('Label renamed:', { instanceName, labelId, newLabelName });
      return new Response(
        JSON.stringify({ success: true, action: 'label_renamed' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Log unhandled events for debugging
    console.log('Unhandled webhook event:', event);
    return new Response(
      JSON.stringify({ received: true, event }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    console.error('Error in uazapi-webhook function:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
