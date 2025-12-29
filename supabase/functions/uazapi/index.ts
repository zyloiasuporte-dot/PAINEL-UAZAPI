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

    const { action, instanceId, instanceName, instanceUrl, instanceToken, phone, userId } = await req.json();

    console.log('UAZAPI Request:', { action, instanceId, instanceName, userId });

    // Get user from auth header for authorization
    const authHeader = req.headers.get('Authorization');
    let authenticatedUserId: string | null = null;
    
    if (authHeader) {
      const token = authHeader.replace('Bearer ', '');
      const { data: { user } } = await supabase.auth.getUser(token);
      authenticatedUserId = user?.id || null;
    }

    // Get user role
    let userRole: string | null = null;
    if (authenticatedUserId) {
      const { data: roleData } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', authenticatedUserId)
        .maybeSingle();
      
      userRole = roleData?.role || null;
      console.log('User role:', userRole);
    }

    switch (action) {
      case 'list': {
        // List instances from database
        let query = supabase.from('instances').select('*');
        
        // If user is client, only show their instances
        if (userRole === 'client' && authenticatedUserId) {
          query = query.eq('user_id', authenticatedUserId);
        }
        
        const { data: instances, error } = await query;
        
        if (error) {
          console.error('Error fetching instances:', error);
          return new Response(
            JSON.stringify({ error: 'Failed to fetch instances' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Fetch status for each instance from UAZAPI
        const instancesWithStatus = await Promise.all(
          (instances || []).map(async (instance) => {
            if (!instance.instance_url || !instance.token) {
              console.log(`Instance ${instance.instance_name}: Missing URL or token`);
              return { ...instance, connectionStatus: 'unknown' };
            }

            try {
              console.log(`Fetching status for ${instance.instance_name} from ${instance.instance_url}`);
              
              const statusResponse = await fetch(`${instance.instance_url}/instance/status`, {
                method: 'GET',
                headers: {
                  'Accept': 'application/json',
                  'token': instance.token,
                },
              });

              if (statusResponse.ok) {
                const statusData = await statusResponse.json();
                
                // Log detalhado para debug
                console.log(`Status response for ${instance.instance_name}:`, {
                  instanceName: instance.instance_name,
                  instanceUrl: instance.instance_url,
                  apiInstanceName: statusData?.instance?.name,
                  instanceStatus: statusData?.instance?.status,
                  connected: statusData?.status?.connected,
                  loggedIn: statusData?.status?.loggedIn,
                });
                
                // UAZAPI status logic:
                // - loggedIn: true = WhatsApp session active (CONNECTED)
                // - instance.status === 'connected' = WhatsApp session active (CONNECTED)
                // - instance.status === 'connecting' = waiting for QR scan (NOT CONNECTED)
                // - connected: true = websocket connected, but may not be logged in
                
                const instanceStatus = statusData?.instance?.status;
                const isLoggedIn = statusData?.status?.loggedIn === true;
                
                // Only consider connected if logged in OR status is explicitly 'connected'
                const isConnected = isLoggedIn || instanceStatus === 'connected';
                
                // Return 'connecting' state for QR waiting
                if (instanceStatus === 'connecting' && !isLoggedIn) {
                  return { ...instance, connectionStatus: 'connecting' };
                }
                  
                return { ...instance, connectionStatus: isConnected ? 'open' : 'close' };
              }
              console.log(`Status request failed for ${instance.instance_name}: ${statusResponse.status}`);
              return { ...instance, connectionStatus: 'close' };
            } catch (error) {
              console.error(`Error fetching status for ${instance.instance_name}:`, error);
              return { ...instance, connectionStatus: 'unknown' };
            }
          })
        );

        return new Response(
          JSON.stringify(instancesWithStatus),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'add': {
        // Add existing UAZAPI instance to database
        if (!instanceName || !instanceUrl || !instanceToken) {
          return new Response(
            JSON.stringify({ error: 'instanceName, instanceUrl and instanceToken are required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const targetUserId = userId || authenticatedUserId;
        if (!targetUserId) {
          return new Response(
            JSON.stringify({ error: 'userId is required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Verify the instance exists in UAZAPI by checking its status
        try {
          const statusResponse = await fetch(`${instanceUrl}/instance/status`, {
            method: 'GET',
            headers: {
              'Accept': 'application/json',
              'token': instanceToken,
            },
          });

          if (!statusResponse.ok) {
            console.error('UAZAPI verification failed:', statusResponse.status);
            return new Response(
              JSON.stringify({ error: 'Não foi possível verificar a instância na UAZAPI. Verifique a URL e o Token.' }),
              { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }

          const statusData = await statusResponse.json();
          console.log('UAZAPI instance verified:', statusData);
        } catch (error) {
          console.error('Error verifying UAZAPI instance:', error);
          return new Response(
            JSON.stringify({ error: 'Erro ao conectar com a UAZAPI. Verifique a URL.' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Save to database
        const { data: newInstance, error: insertError } = await supabase
          .from('instances')
          .insert({
            instance_name: instanceName,
            instance_url: instanceUrl,
            token: instanceToken,
            user_id: targetUserId,
          })
          .select()
          .single();

        if (insertError) {
          console.error('Error inserting instance:', insertError);
          return new Response(
            JSON.stringify({ error: 'Failed to save instance' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        return new Response(
          JSON.stringify({ success: true, instance: newInstance }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'connect': {
        // Connect instance (get QR code)
        if (!instanceId) {
          return new Response(
            JSON.stringify({ error: 'instanceId is required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Get instance from database
        const { data: instance, error: fetchError } = await supabase
          .from('instances')
          .select('*')
          .eq('id', instanceId)
          .single();

        if (fetchError || !instance) {
          return new Response(
            JSON.stringify({ error: 'Instance not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Call UAZAPI connect endpoint
        const response = await fetch(`${instance.instance_url}/instance/connect`, {
          method: 'POST',
          headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json',
            'token': instance.token,
          },
          body: JSON.stringify({ phone: phone || '' }),
        });

        const data = await response.json();
        console.log('UAZAPI connect response:', data);

        return new Response(
          JSON.stringify(data),
          { status: response.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'disconnect': {
        if (!instanceId) {
          return new Response(
            JSON.stringify({ error: 'instanceId is required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Get instance from database
        const { data: instance, error: fetchError } = await supabase
          .from('instances')
          .select('*')
          .eq('id', instanceId)
          .single();

        if (fetchError || !instance) {
          return new Response(
            JSON.stringify({ error: 'Instance not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Call UAZAPI disconnect endpoint
        const response = await fetch(`${instance.instance_url}/instance/disconnect`, {
          method: 'POST',
          headers: {
            'Accept': 'application/json',
            'token': instance.token,
          },
        });

        const data = await response.json();
        console.log('UAZAPI disconnect response:', data);

        return new Response(
          JSON.stringify(data),
          { status: response.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'status': {
        if (!instanceId) {
          return new Response(
            JSON.stringify({ error: 'instanceId is required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Get instance from database
        const { data: instance, error: fetchError } = await supabase
          .from('instances')
          .select('*')
          .eq('id', instanceId)
          .single();

        if (fetchError || !instance) {
          return new Response(
            JSON.stringify({ error: 'Instance not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Call UAZAPI status endpoint
        const response = await fetch(`${instance.instance_url}/instance/status`, {
          method: 'GET',
          headers: {
            'Accept': 'application/json',
            'token': instance.token,
          },
        });

        const data = await response.json();
        console.log('UAZAPI status response:', data);

        return new Response(
          JSON.stringify(data),
          { status: response.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'delete': {
        if (!instanceId) {
          return new Response(
            JSON.stringify({ error: 'instanceId is required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Get instance from database
        const { data: instance, error: fetchError } = await supabase
          .from('instances')
          .select('*')
          .eq('id', instanceId)
          .single();

        if (fetchError || !instance) {
          return new Response(
            JSON.stringify({ error: 'Instance not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Check authorization
        if (userRole !== 'admin') {
          return new Response(
            JSON.stringify({ error: 'Unauthorized' }),
            { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Delete from database first
        const { error: deleteError } = await supabase
          .from('instances')
          .delete()
          .eq('id', instanceId);

        if (deleteError) {
          console.error('Error deleting from database:', deleteError);
          return new Response(
            JSON.stringify({ error: 'Failed to delete instance' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Optionally delete from UAZAPI (if instance has URL and token)
        if (instance.instance_url && instance.token) {
          try {
            const response = await fetch(`${instance.instance_url}/instance`, {
              method: 'DELETE',
              headers: {
                'Accept': 'application/json',
                'token': instance.token,
              },
            });
            console.log('UAZAPI delete response:', response.status);
          } catch (error) {
            console.warn('Error deleting from UAZAPI (ignored):', error);
          }
        }

        return new Response(
          JSON.stringify({ success: true, message: 'Instance deleted' }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      default:
        return new Response(
          JSON.stringify({ error: 'Invalid action' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }
  } catch (error: unknown) {
    console.error('Error in uazapi function:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
