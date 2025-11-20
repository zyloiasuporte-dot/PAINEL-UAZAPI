import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { action, instanceName, qrcode, userId, instanceNumber, token } = await req.json();
    const apiKey = Deno.env.get('EVOLUTION_API_KEY');
    const apiUrl = Deno.env.get('EVOLUTION_API_URL');

    if (!apiKey || !apiUrl) {
      throw new Error('Evolution API credentials not configured');
    }

    // Initialize Supabase client
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    console.log('Evolution API Request:', { action, instanceName, userId, apiUrl });

    const headers = {
      'apikey': apiKey,
      'Content-Type': 'application/json',
    };

    // Get user role if userId is provided
    let userRole = null;
    if (userId) {
      const { data: roleData } = await supabaseClient
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .single();
      
      userRole = roleData?.role;
      console.log(`User role: ${userRole}`);
    }

    let response;

    switch (action) {
      case 'list':
        // Fetch all instances from Evolution API
        response = await fetch(`${apiUrl}/instance/fetchInstances`, {
          method: 'GET',
          headers,
        });
        
        if (response.ok) {
          const allInstances = await response.json();
          
          // If user is admin, return all instances
          if (userRole === 'admin') {
            return new Response(JSON.stringify(allInstances), {
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }
          
          // For clients, filter only their instances
          if (userId) {
            const { data: userInstances } = await supabaseClient
              .from('instances')
              .select('instance_name')
              .eq('user_id', userId);
            
            const userInstanceNames = new Set(userInstances?.map(i => i.instance_name) || []);
            const filteredInstances = allInstances.filter((instance: any) => 
              userInstanceNames.has(instance.name)
            );
            
            return new Response(JSON.stringify(filteredInstances), {
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }
          
          // No userId, return empty array
          return new Response(JSON.stringify([]), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        break;

      case 'create':
        // Check if userId is provided
        if (!userId) {
          return new Response(
            JSON.stringify({ error: 'User ID is required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        // Create new instance
        response = await fetch(`${apiUrl}/instance/create`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            instanceName,
            qrcode: qrcode !== false,
            integration: "WHATSAPP-BAILEYS"
          }),
        });
        
        // If instance created successfully, save to database
        if (response.ok) {
          const instanceData = await response.json();
          
          // Prepare instance data for database
          const instanceDbData: any = {
            user_id: userId,
            instance_name: instanceName,
          };
          
          // Add optional fields if provided
          if (instanceNumber) {
            instanceDbData.instance_number = instanceNumber;
          }
          if (token) {
            instanceDbData.token = token;
          }
          
          console.log("Saving instance to database:", instanceDbData);
          
          const { error: insertError } = await supabaseClient
            .from('instances')
            .insert(instanceDbData);
            
          if (insertError) {
            console.error("Error saving instance to database:", insertError);
            throw insertError;
          }
          
          console.log("Instance saved successfully to database");
          
          return new Response(JSON.stringify(instanceData), {
            status: response.status,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        break;

      case 'connect':
        // Connect instance (get QR code)
        response = await fetch(`${apiUrl}/instance/connect/${instanceName}`, {
          method: 'GET',
          headers,
        });
        break;

      case 'logout':
        // Disconnect instance
        response = await fetch(`${apiUrl}/instance/logout/${instanceName}`, {
          method: 'DELETE',
          headers,
        });
        break;

      case 'status':
        // Get instance connection status
        response = await fetch(`${apiUrl}/instance/connectionState/${instanceName}`, {
          method: 'GET',
          headers,
        });
        break;

      case 'delete':
        // Check if user owns this instance or is admin
        if (userId && userRole !== 'admin') {
          const { data: instanceData } = await supabaseClient
            .from('instances')
            .select('user_id')
            .eq('instance_name', instanceName)
            .single();
          
          if (!instanceData || instanceData.user_id !== userId) {
            return new Response(
              JSON.stringify({ error: 'Unauthorized' }),
              { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }
        }
        
        // Delete instance
        response = await fetch(`${apiUrl}/instance/delete/${instanceName}`, {
          method: 'DELETE',
          headers,
        });
        
        // Delete from database
        if (response.ok) {
          await supabaseClient
            .from('instances')
            .delete()
            .eq('instance_name', instanceName);
        }
        break;

      default:
        return new Response(
          JSON.stringify({ error: 'Invalid action' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }

    const data = await response.json();
    console.log('Evolution API Response:', { action, status: response.status, data });

    return new Response(
      JSON.stringify(data),
      { 
        status: response.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  } catch (error) {
    console.error('Evolution API Error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
