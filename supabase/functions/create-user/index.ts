import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  console.log('[create-user] Function invoked, method:', req.method);
  
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Get the authorization header
    const authHeader = req.headers.get("Authorization");
    console.log('[create-user] Auth header present:', !!authHeader);
    
    if (!authHeader) {
      throw new Error("Missing authorization header");
    }

    // Create Supabase client with service role for admin operations
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    // Create Supabase client with user's JWT for auth validation
    const supabaseUser = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
        global: {
          headers: {
            Authorization: authHeader,
          },
        },
      }
    );

    // Get the current user from the JWT
    const { data: { user }, error: userError } = await supabaseUser.auth.getUser();
    
    if (userError || !user) {
      console.error("Error getting user from JWT:", userError);
      throw new Error("Unauthorized");
    }

    console.log("Current user ID:", user.id);

    // Verify the user is an admin using RPC
    const { data: hasAdminRole, error: roleError } = await supabaseUser.rpc('has_role', {
      _user_id: user.id,
      _role: 'admin'
    });

    console.log("Admin role check result:", hasAdminRole);

    if (roleError) {
      console.error("Error checking admin role:", roleError);
      throw new Error("Error verifying admin status");
    }

    if (!hasAdminRole) {
      throw new Error("Unauthorized: Admin access required");
    }

    // Parse request body
    const { email, password } = await req.json();
    console.log('[create-user] Request body parsed:', { email, passwordLength: password?.length });

    if (!email || !password) {
      throw new Error("Email and password are required");
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      throw new Error("Invalid email format");
    }

    // Validate password length
    if (password.length < 6) {
      throw new Error("Password must be at least 6 characters");
    }

    console.log("[create-user] Creating user with email:", email);

    // Create the user using Admin API (this won't auto-login)
    console.log('[create-user] Calling admin.createUser...');
    const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email: email.trim(),
      password: password,
      email_confirm: true, // Auto-confirm email
    });

    if (createError) {
      console.error("[create-user] Error creating user:", createError);
      
      // Handle specific error cases
      if (createError.message.includes("already registered") || 
          createError.message.includes("User already registered")) {
        throw new Error("Este email já está cadastrado");
      }
      
      throw new Error(createError.message || "Failed to create user");
    }

    if (!newUser.user) {
      console.error('[create-user] No user returned from creation');
      throw new Error("No user returned from creation");
    }

    console.log("[create-user] User created successfully:", newUser.user.id);

    // Create profile for the new user
    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .insert({
        id: newUser.user.id,
        full_name: email.split('@')[0], // Use email username as default name
      });

    if (profileError) {
      console.error("Error creating profile:", profileError);
      // Note: Don't throw here, profile creation is not critical
    }

    // Assign 'client' role to the new user
    const { error: roleInsertError } = await supabaseAdmin
      .from("user_roles")
      .insert({
        user_id: newUser.user.id,
        role: 'client',
      });

    if (roleInsertError) {
      console.error("Error assigning role:", roleInsertError);
      // Note: Don't throw here, role assignment might fail if it already exists
    }

    console.log("[create-user] User setup completed for:", newUser.user.id);

    // Return the user ID for instance creation
    const response = { 
      userId: newUser.user.id,
      email: newUser.user.email,
    };
    
    console.log('[create-user] Returning success response:', response);
    
    return new Response(
      JSON.stringify(response),
      { 
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json' 
        },
        status: 200,
      }
    );
  } catch (error) {
    console.error("[create-user] Error in create-user function:", error);
    
    return new Response(
      JSON.stringify({ 
        error: error instanceof Error ? error.message : "An unknown error occurred" 
      }),
      { 
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json' 
        },
        status: 400,
      }
    );
  }
});
