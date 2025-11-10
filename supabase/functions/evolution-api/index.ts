import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { action, instanceName, qrcode } = await req.json();
    const apiKey = Deno.env.get('EVOLUTION_API_KEY');
    const apiUrl = Deno.env.get('EVOLUTION_API_URL');

    if (!apiKey || !apiUrl) {
      throw new Error('Evolution API credentials not configured');
    }

    console.log('Evolution API Request:', { action, instanceName, apiUrl });

    const headers = {
      'apikey': apiKey,
      'Content-Type': 'application/json',
    };

    let response;

    switch (action) {
      case 'list':
        // Fetch all instances
        response = await fetch(`${apiUrl}/instance/fetchInstances`, {
          method: 'GET',
          headers,
        });
        break;

      case 'create':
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
        // Delete instance
        response = await fetch(`${apiUrl}/instance/delete/${instanceName}`, {
          method: 'DELETE',
          headers,
        });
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
