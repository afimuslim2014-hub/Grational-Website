import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function respond(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return respond({ error: "Sign in first." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return respond({ error: "Moderation service is not configured." }, 503);
  }

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const { data: userData, error: userError } = await callerClient.auth.getUser();
  const actor = userData.user;
  if (userError || !actor?.email_confirmed_at) return respond({ error: "A verified account is required." }, 401);
  const { data: sessionValid, error: sessionError } = await callerClient.rpc("current_session_is_valid");
  if (sessionError || !sessionValid) return respond({ error: "This session must sign in again before moderating." }, 401);

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("suspended_at")
    .eq("id", actor.id)
    .maybeSingle();
  const { data: roles, error: rolesError } = await admin
    .from("role_assignments")
    .select("role")
    .eq("user_id", actor.id)
    .lte("starts_at", new Date().toISOString())
    .gt("ends_at", new Date().toISOString());
  if (profileError || rolesError) return respond({ error: "Could not verify moderation permissions." }, 500);
  if (profile?.suspended_at || !roles?.some((item) => item.role === "moderator" || item.role === "staff")) {
    return respond({ error: "Moderator or staff role required." }, 403);
  }

  let input: {
    reportId?: number;
    action?: string;
    reason?: string;
    message?: string;
  };
  try {
    input = await request.json();
  } catch {
    return respond({ error: "Invalid request body." }, 400);
  }

  if (!Number.isSafeInteger(input.reportId) || !["warn", "kick", "remove_video", "dismiss"].includes(input.action || "")) {
    return respond({ error: "Choose a report and a supported moderation action." }, 400);
  }
  const reason = String(input.reason || "").trim();
  const message = String(input.message || "").trim();
  if (reason.length > 1000 || message.length > 2000) return respond({ error: "The reason or message is too long." }, 400);
  if (reason.length < 5) return respond({ error: "Enter a moderation reason of at least five characters." }, 400);
  if (input.action === "warn" && (reason.length < 5 || message.length < 5)) {
    return respond({ error: "A warning needs a reason and a message of at least five characters." }, 400);
  }

  const { data: report, error: reportError } = await admin
    .from("video_reports")
    .select("id,video_id,status")
    .eq("id", input.reportId)
    .maybeSingle();
  if (reportError || !report) return respond({ error: "Report not found." }, 404);
  if (report.status === "resolved" || report.status === "dismissed") {
    return respond({ error: "This report has already been resolved." }, 409);
  }

  const { data: video, error: videoError } = await admin
    .from("videos")
    .select("id,owner_id,storage_path,title")
    .eq("id", report.video_id)
    .maybeSingle();
  if (videoError || !video) return respond({ error: "Reported video not found." }, 404);

  let resendKey: string | undefined;
  let from: string | undefined;
  let targetEmail: string | undefined;
  if (input.action === "warn") {
    resendKey = Deno.env.get("RESEND_API_KEY");
    from = Deno.env.get("MODERATION_FROM_EMAIL");
    if (!resendKey || !from) return respond({ error: "Warning email delivery is not configured." }, 503);
    const { data: target, error: targetError } = await admin.auth.admin.getUserById(video.owner_id);
    if (targetError || !target.user?.email) return respond({ error: "Could not find the uploader’s email address." }, 404);
    targetEmail = target.user.email;
  }

  const { data: claimedReport, error: claimError } = await admin
    .from("video_reports")
    .update({
      status: "processing",
      reviewed_by: actor.id,
      reviewed_at: new Date().toISOString()
    })
    .eq("id", report.id)
    .in("status", ["pending", "in_review"])
    .select("id")
    .maybeSingle();
  if (claimError) return respond({ error: "Could not reserve this report for review." }, 500);
  if (!claimedReport) return respond({ error: "Another moderator is already handling this report." }, 409);

  let emailStatus: "not_applicable" | "sent" | "failed" | "unknown" = "not_applicable";
  if (input.action === "warn") {
    if (!resendKey || !from || !targetEmail) {
      return respond({ error: "Warning email configuration is incomplete." }, 503);
    }
    let delivery: "sent" | "failed" | "unknown";
    try {
      const emailResponse = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [targetEmail],
          subject: "A Grational moderator sent you a warning",
          text: `A moderator reviewed a report about “${video.title}”.\n\nReason: ${reason}\n\nMessage: ${message}\n\nThis warning was sent by Grational’s moderation team.`
        })
      });
      delivery = emailResponse.ok ? "sent" : "failed";
    } catch {
      delivery = "unknown";
    }
    if (delivery !== "sent") {
      emailStatus = delivery;
      const { error: auditError } = await admin.from("moderation_actions").insert({
        report_id: report.id,
        video_id: video.id,
        actor_id: actor.id,
        target_user_id: video.owner_id,
        action: "warn",
        reason,
        message,
        email_status: emailStatus
      });
      if (auditError) return respond({ error: "Warning delivery was not confirmed, and its audit record could not be saved." }, 500);
      if (delivery === "failed") {
        const { error: releaseError } = await admin.from("video_reports")
          .update({ status: "in_review", reviewed_by: null, reviewed_at: null })
          .eq("id", report.id)
          .eq("status", "processing")
          .eq("reviewed_by", actor.id);
        if (releaseError) return respond({ error: "Warning delivery failed, but the report could not be returned to the review queue." }, 500);
        return respond({ error: "The warning email was rejected; the report remains open for review." }, 502);
      }
      return respond({ error: "Email delivery could not be confirmed; the report is held in processing to prevent a duplicate warning." }, 502);
    }
    emailStatus = "sent";
  }

  if (input.action === "kick") {
    const { error } = await admin.from("user_security").upsert({
      user_id: video.owner_id,
      force_reauth_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    });
    if (error) return respond({ error: "Could not require the uploader to sign in again." }, 500);
  }

  if (input.action === "remove_video") {
    const { error: storageError } = await admin.storage.from("videos").remove([video.storage_path]);
    if (storageError) return respond({ error: "Could not remove the video file." }, 500);
    const { error: updateError } = await admin.from("videos").update({
      is_removed: true,
      removed_at: new Date().toISOString(),
      removed_by: actor.id
    }).eq("id", video.id);
    if (updateError) return respond({ error: "The file was removed, but the video record could not be updated." }, 500);
  }

  const finalStatus = input.action === "dismiss" ? "dismissed" : "resolved";
  const { error: actionError } = await admin.from("moderation_actions").insert({
    report_id: report.id,
    video_id: video.id,
    actor_id: actor.id,
    target_user_id: video.owner_id,
    action: input.action,
    reason,
    message,
    email_status: emailStatus
  });
  if (actionError) return respond({ error: "The action was applied, but its audit record could not be saved; the report remains in processing." }, 500);

  const { data: completedReport, error: reportUpdateError } = await admin.from("video_reports").update({
    status: finalStatus,
    moderator_notes: message || reason,
    reviewed_by: actor.id,
    reviewed_at: new Date().toISOString()
  }).eq("id", report.id).eq("status", "processing").eq("reviewed_by", actor.id)
    .select("id")
    .maybeSingle();
  if (reportUpdateError) return respond({ error: "The action and audit were recorded, but the report status could not be updated." }, 500);
  if (!completedReport) return respond({ error: "The action was applied, but this report is no longer reserved by this moderator." }, 409);

  return respond({ ok: true, status: finalStatus });
});
