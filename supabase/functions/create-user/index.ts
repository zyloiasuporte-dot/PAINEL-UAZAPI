import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import * as jose from "https://deno.land/x/jose@v5.2.0/index.ts";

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

    // Decode JWT to extract user ID
    const jwt = authHeader.replace('Bearer ', '');
    let adminUserId: string;

    try {
      const decoded = jose.decodeJwt(jwt);
      adminUserId = decoded.sub as string;
      
      if (!adminUserId) {
        throw new Error("Invalid JWT: missing user ID");
      }
      console.log("Decoded admin user ID from JWT:", adminUserId);
    } catch (e) {
      console.error("Error decoding JWT:", e);
      throw new Error("Invalid authorization token");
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

    // Verify the user is an admin using RPC
    const { data: hasAdminRole, error: roleError } = await supabaseAdmin.rpc('has_role', {
      _user_id: adminUserId,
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

    console.log("[create-user] Checking if user exists with email:", email);

    // Check if user already exists
    const { data: existingUsers } = await supabaseAdmin.auth.admin.listUsers();
    const existingUser = existingUsers?.users?.find(u => u.email === email.trim());

    let userId: string;
    
    if (existingUser) {
      console.log("[create-user] User already exists, using existing ID:", existingUser.id);
      userId = existingUser.id;

      // Ensure profile exists for existing user
      const { data: existingProfile } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .eq("id", userId)
        .single();

      if (!existingProfile) {
        console.log("[create-user] Creating missing profile for existing user");
        const { error: profileError } = await supabaseAdmin
          .from("profiles")
          .insert({
            id: userId,
            full_name: email.split('@')[0],
          });

        if (profileError) {
          console.error("Error creating profile for existing user:", profileError);
        }
      }

      // Ensure role exists for existing user
      const { data: existingRole } = await supabaseAdmin
        .from("user_roles")
        .select("id")
        .eq("user_id", userId)
        .single();

      if (!existingRole) {
        console.log("[create-user] Creating missing role for existing user");
        const { error: roleError } = await supabaseAdmin
          .from("user_roles")
          .insert({
            user_id: userId,
            role: 'client',
          });

        if (roleError) {
          console.error("Error creating role for existing user:", roleError);
        }
      }
    } else {
      console.log("[create-user] Creating new user with email:", email);

      // Create the user using Admin API
      const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
        email: email.trim(),
        password: password,
        email_confirm: true, // Auto-confirm email
      });

      if (createError) {
        console.error("[create-user] Error creating user:", createError);
        throw new Error(createError.message || "Failed to create user");
      }

      if (!newUser.user) {
        console.error('[create-user] No user returned from creation');
        throw new Error("No user returned from creation");
      }

      console.log("[create-user] User created successfully:", newUser.user.id);
      userId = newUser.user.id;

      // Create profile for the new user
      const { error: profileError } = await supabaseAdmin
        .from("profiles")
        .insert({
          id: userId,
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
          user_id: userId,
          role: 'client',
        });

      if (roleInsertError) {
        console.error("Error assigning role:", roleInsertError);
        // Note: Don't throw here, role assignment might fail if it already exists
      }
    }

    console.log("[create-user] User setup completed for:", userId);

    // Return the user ID for instance creation
    const response = { 
      userId: userId,
      email: email.trim(),
      isExisting: !!existingUser,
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
