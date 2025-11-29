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
    const { action, instanceName, qrcode, userId, instanceNumber, token, number } = await req.json();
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
        .eq('user_id', userId);
      
      const isAdmin = roleData?.some(r => r.role === 'admin');
      userRole = isAdmin ? 'admin' : 'client';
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
        console.log("=== BACKEND: CREATE action received ===");
        console.log("CREATE payload:", { instanceName, userId, instanceNumber, token, qrcode });
        
        // Check if userId is provided
        if (!userId) {
          console.error("CREATE: User ID is missing");
          return new Response(
            JSON.stringify({ error: 'User ID is required' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        const createPayload = {
          instanceName,
          number,
          qrcode: qrcode !== false,
          integration: "WHATSAPP-BAILEYS"
        };
        
        console.log("CREATE: Calling Evolution API with payload:", createPayload);
        
        // Call external Evolution API to create instance
        response = await fetch(`${apiUrl}/instance/create`, {
          method: 'POST',
          headers,
          body: JSON.stringify(createPayload),
        });
        
        console.log("CREATE: Evolution API response status:", response.status);
        
        // Read response body for logging and optional return
        const responseText = await response.text();
        console.log("CREATE: Evolution API response body:", responseText);
        
        let instanceData: any = null;
        try {
          instanceData = responseText ? JSON.parse(responseText) : null;
        } catch (e) {
          console.error("CREATE: Failed to parse Evolution API response JSON:", e);
        }
        
        // Extract instance_number and token from Evolution API response
        let extractedNumber: string | null = null;
        let extractedToken: string | null = null;

        if (instanceData && response.ok) {
          // Try different response structures from Evolution API
          extractedNumber = 
            instanceData?.instance?.number || 
            instanceData?.number || 
            instanceData?.instance?.instanceNumber || 
            null;
          
          extractedToken = 
            instanceData?.instance?.token || 
            instanceData?.token || 
            instanceData?.hash?.apikey || 
            instanceData?.apikey ||
            null;
          
          console.log("CREATE: Extracted from Evolution API:", { 
            number: extractedNumber, 
            token: extractedToken 
          });
        }
        
        // Always try to save instance to database, even if Evolution API fails
        const instanceDbData: any = {
          user_id: userId,
          instance_name: instanceName,
        };
        
        // Use extracted values from Evolution API, or fallback to passed parameters
        // Priority: number from request > extractedNumber > instanceNumber
        if (number || extractedNumber || instanceNumber) {
          instanceDbData.instance_number = number || extractedNumber || instanceNumber;
        }
        if (extractedToken || token) {
          instanceDbData.token = extractedToken || token;
        }

        console.log("CREATE: Final data to save in DB:", instanceDbData);
        
        console.log("CREATE: Saving instance to database:", instanceDbData);
        
        const { data: insertData, error: insertError } = await supabaseClient
          .from('instances')
          .insert(instanceDbData)
          .select();
          
        if (insertError) {
          console.error("CREATE: Error saving instance to database:", insertError);
          console.error("CREATE: Insert error details:", JSON.stringify(insertError, null, 2));
          return new Response(
            JSON.stringify({ error: `Failed to save instance: ${insertError.message}` }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        console.log("CREATE: Instance saved successfully to database:", insertData);
        
        // If Evolution API succeeded, return its data; otherwise return a warning but still 200
        if (response.ok) {
          return new Response(
            JSON.stringify({
              instance: insertData?.[0] || null,
              evolution: instanceData,
            }),
            {
              status: 200,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            }
          );
        } else {
          console.warn("CREATE: Evolution API failed, but instance saved in database.");
          return new Response(
            JSON.stringify({
              instance: insertData?.[0] || null,
              warning: `Evolution API returned status ${response.status}`,
              evolutionError: responseText,
            }),
            {
              status: 200,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            }
          );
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
        
        // Try to delete from Evolution API
        response = await fetch(`${apiUrl}/instance/delete/${instanceName}`, {
          method: 'DELETE',
          headers,
        });
        
        // Always delete from database, regardless of Evolution API response
        // (instance might not exist in Evolution but still be in our DB)
        const { error: deleteError } = await supabaseClient
          .from('instances')
          .delete()
          .eq('instance_name', instanceName);
        
        if (deleteError) {
          console.error('Error deleting from database:', deleteError);
          return new Response(
            JSON.stringify({ error: 'Failed to delete from database' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        // If Evolution API returned 404, treat as success (instance already gone)
        if (response.status === 404) {
          console.log('Instance not found in Evolution API, but deleted from database');
          return new Response(
            JSON.stringify({ 
              status: 'SUCCESS', 
              error: false,
              response: { message: 'Instance deleted from database' }
            }),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        // If Evolution API succeeded, return success
        if (response.ok) {
          const evolutionData = await response.json();
          console.log('Instance deleted successfully from both Evolution API and database');
          return new Response(
            JSON.stringify(evolutionData),
            { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        // For other errors, log but still return success since DB deletion worked
        console.warn('Evolution API deletion failed but DB deletion succeeded:', response.status);
        return new Response(
          JSON.stringify({ 
            status: 'SUCCESS', 
            error: false,
            response: { message: 'Instance deleted from database (Evolution API error ignored)' }
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );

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
