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

    // UAZAPI sends EventType and instanceName (not event and instance)
    const event = payload.EventType || payload.event;
    const instanceName = payload.instanceName || payload.instance;
    
    // Find the instance by name in our database (case-insensitive)
    const { data: instance, error: instanceError } = await supabase
      .from('instances')
      .select('id, instance_url, token')
      .ilike('instance_name', instanceName)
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

    // Handle label events - UAZAPI sends 'chat_labels' event with all current labels
    if (event === 'chat_labels') {
      const chat = payload.chat;
      const phoneNumber = chat?.wa_chatid || chat?.phone;
      const waLabels = chat?.wa_label || [];

      if (!phoneNumber) {
        console.log('Missing phone in webhook data:', chat);
        return new Response(
          JSON.stringify({ error: 'Missing phone number' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Clean phone number (remove @s.whatsapp.net if present)
      const cleanPhone = phoneNumber.replace('@s.whatsapp.net', '').replace('@c.us', '').replace(/[^0-9]/g, '');

      // Delete existing labels for this contact first
      await supabase
        .from('contact_labels')
        .delete()
        .eq('instance_id', instance.id)
        .eq('phone_number', cleanPhone);

      // Extract unique label IDs from wa_label array (format: "owner:labelId")
      const uniqueLabelIds = [...new Set(waLabels.map((l: string) => l.split(':')[1]))];

      // Insert new labels
      for (const labelId of uniqueLabelIds) {
        const { error: upsertError } = await supabase
          .from('contact_labels')
          .upsert({
            instance_id: instance.id,
            phone_number: cleanPhone,
            label_id: String(labelId),
            label_name: `Label ${labelId}`,
            updated_at: new Date().toISOString(),
          }, {
            onConflict: 'instance_id,phone_number,label_id'
          });

        if (upsertError) {
          console.error('Error upserting label:', upsertError);
        }
      }

      console.log('Labels synced:', { instanceName, cleanPhone, labelIds: uniqueLabelIds });
      return new Response(
        JSON.stringify({ success: true, action: 'labels_synced', count: uniqueLabelIds.length }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Handle legacy label events
    if (event === 'labels.chat.added' || event === 'label.association') {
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
