import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type ProvisionRequest = {
  token?: string;
  action?: "create" | "update" | "delete";
  oldEmail?: string;
  email?: string;
  name?: string;
  role?: string;
  canBeAssigned?: boolean;
  super?: boolean;
  receive_concern?: boolean;
  receiveConcern?: boolean;
};

function resolveReceiveConcernFlag(body: ProvisionRequest): boolean {
  return body.receive_concern === true || body.receiveConcern === true;
}

function normalizeEmail(value: string | undefined | null): string {
  return String(value || "")
    .trim()
    .toLowerCase();
}

async function findAuthUserByEmail(
  supabase: ReturnType<typeof createClient>,
  email: string,
) {
  let page = 1;
  const perPage = 200;

  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage,
    });

    if (error) {
      return { user: null, error };
    }

    const users = data?.users || [];
    const matched = users.find(
      (user) => normalizeEmail(user.email) === normalizeEmail(email),
    );

    if (matched) {
      return { user: matched, error: null };
    }

    if (users.length < perPage) {
      return { user: null, error: null };
    }

    page += 1;
  }
}

// Listing users fails for everyone if any one auth row is malformed, so prefer
// the id stored on the member and only fall back to searching by email.
async function findMemberAuthUser(
  supabase: ReturnType<typeof createClient>,
  authUserId: string | null | undefined,
  email: string,
) {
  if (authUserId) {
    const { data } = await supabase.auth.admin.getUserById(authUserId);
    if (data?.user && normalizeEmail(data.user.email) === normalizeEmail(email)) {
      return { user: data.user, error: null };
    }
  }

  return findAuthUserByEmail(supabase, email);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const body = (await req.json().catch(() => ({}))) as ProvisionRequest;

  const expectedToken = Deno.env.get("MEMBER_PROVISION_TOKEN") || "";
  // console.log("Expected token:", expectedToken);
  // console.log("Received token:", body.token);

  if (!expectedToken) {
    return new Response(
      JSON.stringify({ error: "MEMBER_PROVISION_TOKEN is not configured." }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  if (body.token !== expectedToken) {
    return new Response(
      JSON.stringify({
        error: "Unauthorized.",
        debug: {
          receivedLength: body.token?.length || 0,
          expectedLength: expectedToken.length,
        },
      }),
      {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(
      JSON.stringify({
        error: "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  const action = body.action || "create";
  const oldEmail = normalizeEmail(body.oldEmail);
  const email = normalizeEmail(body.email);
  const name = String(body.name || "").trim();
  const role = String(body.role || "")
    .trim()
    .toLowerCase();

  if (action === "create" && (!email || !name || !role)) {
    return new Response(
      JSON.stringify({ error: "Missing required fields: email, name, role." }),
      {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  if (action === "create") {
    const createResult = await supabase.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: name ? { name } : undefined,
    });

    if (createResult.error) {
      const code = createResult.error.code || "";
      const message = String(createResult.error.message || "").toLowerCase();
      const alreadyExists =
        code === "email_exists" ||
        createResult.error.status === 422 ||
        message.includes("already");

      if (!alreadyExists) {
        return new Response(
          JSON.stringify({
            error: `Failed to create auth user: ${createResult.error.message}`,
          }),
          {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }
    }

    const memberPayload = {
      email,
      name,
      role,
      can_be_assigned: body.canBeAssigned === true,
      super: body.super === true,
      receive_concern: resolveReceiveConcernFlag(body),
    };

    const { data: memberRows, error: memberError } = await supabase
      .from("members")
      .upsert(memberPayload, { onConflict: "email" })
      .select();

    if (memberError) {
      return new Response(
        JSON.stringify({
          error: `Failed to upsert members row: ${memberError.message}`,
        }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    return new Response(
      JSON.stringify({
        ok: true,
        action,
        member: memberRows?.[0] || null,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  if (action === "update") {
    if (!oldEmail || !email || !name || !role) {
      return new Response(
        JSON.stringify({
          error:
            "Missing required fields for update: oldEmail, email, name, role.",
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const { data: existingMember, error: lookupError } = await supabase
      .from("members")
      .select("email,name,role,can_be_assigned,super,receive_concern,auth_user_id")
      .ilike("email", oldEmail)
      .maybeSingle();

    if (lookupError) {
      return new Response(
        JSON.stringify({
          error: `Failed to look up member: ${lookupError.message}`,
        }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    if (!existingMember) {
      return new Response(JSON.stringify({ error: "Member not found." }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Use the actual stored email for all subsequent DB operations
    const storedEmail = existingMember.email;

    if (normalizeEmail(storedEmail) !== email) {
      const { data: duplicateMember, error: duplicateError } = await supabase
        .from("members")
        .select("email")
        .ilike("email", email)
        .maybeSingle();

      if (duplicateError) {
        return new Response(
          JSON.stringify({
            error: `Failed to validate target email: ${duplicateError.message}`,
          }),
          {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }

      if (duplicateMember) {
        return new Response(
          JSON.stringify({
            error: "Another member already uses that email address.",
          }),
          {
            status: 409,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }
    }

    const nextMemberData = {
      email,
      name,
      role,
      can_be_assigned: body.canBeAssigned === true,
      super: body.super === true,
      receive_concern: resolveReceiveConcernFlag(body),
    };

    const { data: memberRows, error: memberError } = await supabase
      .from("members")
      .update(nextMemberData)
      .eq("email", storedEmail)
      .select();

    if (memberError) {
      return new Response(
        JSON.stringify({
          error: `Failed to update member: ${memberError.message}`,
        }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const rollbackMember = async () => {
      const rollbackPayload = {
        email: normalizeEmail(existingMember.email),
        name: String(existingMember.name || "").trim(),
        role: String(existingMember.role || "")
          .trim()
          .toLowerCase(),
        can_be_assigned: existingMember.can_be_assigned === true,
        super: existingMember.super === true,
        receive_concern: existingMember.receive_concern === true,
      };

      const { error } = await supabase
        .from("members")
        .update(rollbackPayload)
        .eq("email", storedEmail);

      return !error;
    };

    let authLookup = await findMemberAuthUser(
      supabase,
      existingMember.auth_user_id,
      storedEmail,
    );

    if (!authLookup.user && !authLookup.error && normalizeEmail(storedEmail) !== email) {
      authLookup = await findAuthUserByEmail(supabase, email);
    }

    if (authLookup.error) {
      await rollbackMember();
      return new Response(
        JSON.stringify({
          error: `Auth lookup failed: ${authLookup.error.message}`,
        }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    if (authLookup.user?.id) {
      const emailChanging = normalizeEmail(storedEmail) !== email;
      const authUpdatePayload: {
        email?: string;
        email_confirm?: boolean;
        user_metadata?: { name?: string };
      } = {
        user_metadata: name ? { name } : undefined,
      };

      if (emailChanging) {
        authUpdatePayload.email = email;
        authUpdatePayload.email_confirm = true;
      }

      const { error: authUpdateError } =
        await supabase.auth.admin.updateUserById(
          authLookup.user.id,
          authUpdatePayload,
        );

      if (authUpdateError) {
        await rollbackMember();
        return new Response(
          JSON.stringify({
            error: `Auth update failed: ${authUpdateError.message}`,
          }),
          {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        action,
        member: memberRows?.[0] || null,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  if (action === "delete") {
    if (!email) {
      return new Response(
        JSON.stringify({ error: "Missing required field for delete: email." }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const { data: existingMember, error: existingError } = await supabase
      .from("members")
      .select("email,name,auth_user_id")
      .eq("email", email)
      .maybeSingle();

    if (existingError) {
      return new Response(
        JSON.stringify({
          error: `Failed to load member before delete: ${existingError.message}`,
        }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    if (!existingMember) {
      return new Response(JSON.stringify({ error: "Member not found." }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const existingEmail = normalizeEmail(existingMember.email);

    const { error: deleteMemberError } = await supabase
      .from("members")
      .delete()
      .eq("email", existingEmail);

    if (deleteMemberError) {
      return new Response(
        JSON.stringify({
          error: `Failed to delete member row: ${deleteMemberError.message}`,
        }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const { user: authUser, error: authFindError } = await findMemberAuthUser(
      supabase,
      existingMember.auth_user_id,
      existingEmail,
    );

    if (authFindError) {
      return new Response(
        JSON.stringify({
          error: `Member deleted, but auth lookup failed: ${authFindError.message}`,
        }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    if (authUser?.id) {
      // These rows reference the auth user and would block deleting it.
      const { error: pushDeleteError } = await supabase
        .from("push_subscriptions")
        .delete()
        .eq("user_id", authUser.id);

      if (pushDeleteError) {
        console.error("Failed to delete push subscriptions:", pushDeleteError);
      }

      const { error: authDeleteError } = await supabase.auth.admin.deleteUser(
        authUser.id,
      );

      if (authDeleteError) {
        return new Response(
          JSON.stringify({
            error: `Member deleted, but auth user delete failed: ${authDeleteError.message}`,
          }),
          {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        action,
        deletedEmail: existingEmail,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  return new Response(
    JSON.stringify({ error: `Unsupported action: ${String(action)}` }),
    {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
