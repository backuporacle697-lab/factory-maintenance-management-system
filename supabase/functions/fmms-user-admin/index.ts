import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const reply = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return reply({ error: "Server configuration is incomplete" }, 500);

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return reply({ error: "Authentication required" }, 401);

  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: callerResult, error: callerError } = await admin.auth.getUser(token);
  if (callerError || !callerResult.user) return reply({ error: "Invalid or expired session" }, 401);
  const callerId = callerResult.user.id;

  const { data: superAdminRole, error: roleCheckError } = await admin
    .from("user_factory_roles")
    .select("id")
    .eq("user_id", callerId)
    .eq("role", "Super Admin")
    .eq("active", true)
    .limit(1)
    .maybeSingle();
  if (roleCheckError) return reply({ error: roleCheckError.message }, 500);
  if (!superAdminRole) return reply({ error: "Only Super Admin can manage users" }, 403);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ error: "Invalid JSON body" }, 400); }
  const action = body.action;

  if (action === "set_password") {
    const userId = String(body.user_id || "");
    const password = String(body.password || "");
    if (!userId || password.length < 10) return reply({ error: "Select a user and enter a password of at least 10 characters." }, 400);
    const { data: target, error: targetError } = await admin.from("profiles").select("id,full_name,email").eq("id", userId).maybeSingle();
    if (targetError || !target) return reply({ error: "User profile not found" }, 404);
    const { error: passwordError } = await admin.auth.admin.updateUserById(userId, { password });
    if (passwordError) return reply({ error: passwordError.message }, 400);
    await admin.from("audit_logs").insert({
      actor_id: callerId, action: "user.password_changed_by_admin",
      entity_type: "user", entity_id: userId,
      details: { email: target.email, changed_by_super_admin: true },
    });
    return reply({ success: true, message: "User password updated successfully." });
  }

  if (action === "invite") {
    const email = String(body.email || "").trim().toLowerCase();
    const fullName = String(body.full_name || "").trim();
    const username = String(body.username || "").trim();
    const role = String(body.role || "");
    const factoryId = body.factory_id ? String(body.factory_id) : null;
    const departmentId = body.department_id ? String(body.department_id) : null;
    const allowedRoles = ["Central Management", "Factory Manager", "Department Manager", "Maintenance Manager", "Maintenance Engineer", "Store Incharge", "Purchase Officer", "Safety Officer", "Management Viewer"];

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({ error: "Enter a valid email address" }, 400);
    if (!fullName) return reply({ error: "Full name is required" }, 400);
    if (!/^[A-Za-z0-9._-]{3,32}$/.test(username)) return reply({ error: "Username must be 3–32 characters: letters, numbers, dot, underscore or hyphen." }, 400);
    const { data: usernameTaken } = await admin.from("profiles").select("id").ilike("username", username).limit(1).maybeSingle();
    if (usernameTaken) return reply({ error: "That username is already in use." }, 409);
    if (!allowedRoles.includes(role)) return reply({ error: "Select a permitted role. Super Admin is not assignable from this form." }, 400);
    if (role !== "Central Management" && !factoryId) return reply({ error: "Select a factory for this role" }, 400);
    if (departmentId && !factoryId) return reply({ error: "A department assignment requires a factory" }, 400);

    if (factoryId) {
      const { data: factory, error } = await admin.from("factories").select("id,active").eq("id", factoryId).maybeSingle();
      if (error || !factory?.active) return reply({ error: "Selected factory does not exist or is inactive" }, 400);
    }
    if (departmentId) {
      const { data: department, error } = await admin.from("departments").select("id,factory_id,active").eq("id", departmentId).maybeSingle();
      if (error || !department?.active || department.factory_id !== factoryId) return reply({ error: "Selected department is not active in this factory" }, 400);
    }

    const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, { data: { full_name: fullName } });
    if (inviteError || !invited.user) return reply({ error: inviteError?.message || "Invitation could not be created" }, 400);

    // Skip email-confirmation gating for FMMS accounts. The invitation link may still be
    // used by the user to establish their password, but confirmation is set by the admin.
    const { error: confirmationError } = await admin.auth.admin.updateUserById(invited.user.id, {
      email_confirm: true,
    });
    if (confirmationError) {
      await admin.auth.admin.deleteUser(invited.user.id);
      return reply({ error: "User was invited but email confirmation could not be disabled: " + confirmationError.message }, 500);
    }

    const { error: profileError } = await admin.from("profiles").upsert({
      id: invited.user.id, full_name: fullName, email, username, active: true,
    }, { onConflict: "id" });
    if (profileError) {
      await admin.auth.admin.deleteUser(invited.user.id);
      return reply({ error: "User invitation created but profile setup failed: " + profileError.message }, 500);
    }

    const { error: assignmentError } = await admin.from("user_factory_roles").insert({
      user_id: invited.user.id, role, factory_id: factoryId, department_id: departmentId, active: true,
    });
    if (assignmentError) {
      await admin.auth.admin.deleteUser(invited.user.id);
      return reply({ error: "User invitation created but role assignment failed: " + assignmentError.message }, 500);
    }
    await admin.from("audit_logs").insert({
      actor_id: callerId, factory_id: factoryId,
      action: "user.invited", entity_type: "user", entity_id: invited.user.id,
      details: { email, full_name: fullName, role },
    });
    return reply({ success: true, message: "Invitation sent and access assigned." });
  }

  if (action === "update_user") {
    const userId = String(body.user_id || "");
    const fullName = String(body.full_name || "").trim();
    const username = String(body.username || "").trim();
    const active = body.active;
    if (!userId || !fullName || !/^[A-Za-z0-9._-]{3,32}$/.test(username) || typeof active !== "boolean") return reply({ error: "User, full name, valid username and active status are required" }, 400);
    const { data: usernameTaken } = await admin.from("profiles").select("id").ilike("username", username).neq("id", userId).limit(1).maybeSingle();
    if (usernameTaken) return reply({ error: "That username is already in use." }, 409);
    if (userId === callerId && active === false) return reply({ error: "You cannot deactivate your own Super Admin account" }, 400);
    if (active === false) {
      const { data: targetSuperAdmin } = await admin.from("user_factory_roles").select("id").eq("user_id", userId).eq("role", "Super Admin").eq("active", true).limit(1).maybeSingle();
      if (targetSuperAdmin) {
        const { count } = await admin.from("user_factory_roles").select("id", { count: "exact", head: true }).eq("role", "Super Admin").eq("active", true);
        if ((count || 0) <= 1) return reply({ error: "The last active Super Admin cannot be deactivated." }, 400);
      }
    }
    const { error } = await admin.from("profiles").update({ full_name: fullName, username, active }).eq("id", userId);
    if (error) return reply({ error: error.message }, 400);
    if (!active) {
      const { error: assignmentsError } = await admin.from("user_factory_roles").update({ active: false }).eq("user_id", userId);
      if (assignmentsError) return reply({ error: assignmentsError.message }, 400);
    }
    await admin.from("audit_logs").insert({
      actor_id: callerId, action: active ? "user.updated" : "user.deactivated",
      entity_type: "user", entity_id: userId, details: { full_name: fullName, active },
    });
    return reply({ success: true, message: active ? "User profile updated." : "User deactivated; historical records retained." });
  }

  if (action === "assign_role") {
    const userId = String(body.user_id || "");
    const role = String(body.role || "");
    const factoryId = body.factory_id ? String(body.factory_id) : null;
    const departmentId = body.department_id ? String(body.department_id) : null;
    const allowedRoles = ["Central Management", "Factory Manager", "Department Manager", "Maintenance Manager", "Maintenance Engineer", "Store Incharge", "Purchase Officer", "Safety Officer", "Management Viewer"];
    if (!userId || !allowedRoles.includes(role)) return reply({ error: "Invalid user or role" }, 400);
    if (role !== "Central Management" && !factoryId) return reply({ error: "Select a factory for this role" }, 400);
    if (departmentId) {
      const { data: department } = await admin.from("departments").select("id,factory_id,active").eq("id", departmentId).maybeSingle();
      if (!department?.active || department.factory_id !== factoryId) return reply({ error: "Department must be active and belong to selected factory" }, 400);
    }
    const { data: targetUser, error: targetUserError } = await admin.from("profiles").select("id").eq("id", userId).maybeSingle();
    if (targetUserError || !targetUser) return reply({ error: "User profile not found" }, 404);
    if (factoryId) {
      const { data: factory } = await admin.from("factories").select("id,active").eq("id", factoryId).maybeSingle();
      if (!factory?.active) return reply({ error: "Selected factory is not active" }, 400);
    }
    const { error } = await admin.from("user_factory_roles").insert({
      user_id: userId, role, factory_id: factoryId, department_id: departmentId, active: true,
    });
    if (error) return reply({ error: error.message }, 400);
    await admin.from("audit_logs").insert({
      actor_id: callerId, factory_id: factoryId,
      action: "user.role_assigned", entity_type: "user", entity_id: userId,
      details: { role },
    });
    return reply({ success: true, message: "Role assignment added." });
  }

  if (action === "set_assignment_active") {
    const assignmentId = String(body.assignment_id || "");
    const active = body.active;
    if (!assignmentId || typeof active !== "boolean") return reply({ error: "Assignment and status are required" }, 400);
    const { data: assignment, error: readError } = await admin.from("user_factory_roles").select("id,user_id,role").eq("id", assignmentId).maybeSingle();
    if (readError || !assignment) return reply({ error: "Assignment not found" }, 404);
    if (assignment.user_id === callerId && assignment.role === "Super Admin" && !active) return reply({ error: "You cannot remove your own Super Admin assignment" }, 400);
    if (assignment.role === "Super Admin" && !active) {
      const { count } = await admin.from("user_factory_roles").select("id", { count: "exact", head: true }).eq("role", "Super Admin").eq("active", true);
      if ((count || 0) <= 1) return reply({ error: "The last active Super Admin assignment cannot be removed." }, 400);
    }
    const { error } = await admin.from("user_factory_roles").update({ active }).eq("id", assignmentId);
    if (error) return reply({ error: error.message }, 400);
    await admin.from("audit_logs").insert({
      actor_id: callerId, action: active ? "user.role_reactivated" : "user.role_deactivated",
      entity_type: "user_role_assignment", entity_id: assignmentId,
      details: { user_id: assignment.user_id, role: assignment.role, active },
    });
    return reply({ success: true, message: active ? "Assignment reactivated." : "Assignment deactivated." });
  }

  return reply({ error: "Unsupported action" }, 400);
});
