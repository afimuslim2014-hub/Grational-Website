(() => {
  const governance = window.GrationalGovernance;
  const client = governance.client();
  const $ = (id) => document.getElementById(id);

  function reportCard(report, video) {
    const article = document.createElement("article");
    article.className = "report";
    const media = document.createElement("div");
    const player = document.createElement("video");
    player.controls = true;
    player.playsInline = true;
    player.preload = "metadata";
    player.src = client.storage.from("videos").getPublicUrl(video.storage_path).data.publicUrl;
    media.appendChild(player);
    const content = document.createElement("div");
    const title = document.createElement("h2");
    title.textContent = video.title || `Video #${video.id}`;
    const details = document.createElement("p");
    details.textContent = `Report #${report.id} · submitted ${governance.date(report.created_at)} · account ${video.owner_id}`;
    const reason = document.createElement("p");
    reason.textContent = `Reporter’s reason: ${report.reason}`;
    const resolutionReason = document.createElement("input");
    resolutionReason.type = "text";
    resolutionReason.maxLength = 1000;
    resolutionReason.placeholder = "Reason for the moderation action (required)";
    const warning = document.createElement("textarea");
    warning.maxLength = 2000;
    warning.placeholder = "Message shown in the uploader’s Grational notifications";
    const actions = document.createElement("div");
    actions.className = "actions";
    const controls = [
      ["Send in-site warning", "warn", false],
      ["Force re-login", "kick", true],
      ["Remove video", "remove_video", true],
      ["Dismiss report", "dismiss", false]
    ];
    controls.forEach(([label, action, confirmAction]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      if (confirmAction) button.classList.add("danger");
      button.addEventListener("click", async () => {
        const reasonText = resolutionReason.value.trim();
        const messageText = warning.value.trim();
        if (reasonText.length < 5) {
          governance.status("Add a moderation reason of at least five characters.", true);
          resolutionReason.focus();
          return;
        }
        if (action === "warn" && messageText.length < 5) {
          governance.status("Add a warning message of at least five characters.", true);
          warning.focus();
          return;
        }
        if (confirmAction && !window.confirm(`${label} for “${video.title}”? This action cannot be undone.`)) return;
        button.disabled = true;
        const { error } = await client.functions.invoke("moderation-action", {
          body: {
            reportId: report.id,
            action,
            reason: reasonText,
            message: messageText
          }
        });
        if (error) {
          governance.status(error.message || "Moderation action failed.", true);
          button.disabled = false;
          return;
        }
        governance.status(action === "warn" ? "In-site warning notification created and report resolved." : "Moderation action recorded and report resolved.");
        await loadReports();
      });
      actions.appendChild(button);
    });
    content.append(title, details, reason, resolutionReason, warning, actions);
    article.append(media, content);
    return article;
  }

  async function loadReports() {
    const list = $("reportList");
    list.replaceChildren();
    const { data: reports, error } = await client.from("video_reports")
      .select("id,video_id,reason,status,created_at")
      .in("status", ["pending", "in_review"])
      .order("created_at", { ascending: true })
      .limit(100);
    if (error) throw error;
    if (!reports?.length) {
      list.textContent = "No open video reports.";
      return;
    }
    const ids = [...new Set(reports.map((report) => report.video_id))];
    const { data: videos, error: videoError } = await client.from("videos")
      .select("id,owner_id,title,storage_path,is_removed")
      .in("id", ids);
    if (videoError) throw videoError;
    const videoById = new Map((videos || []).map((video) => [video.id, video]));
    reports.forEach((report) => {
      const video = videoById.get(report.video_id);
      if (!video) return;
      list.appendChild(reportCard(report, video));
    });
  }

  async function init() {
    if (!client || !window.GrationalCloudMode) {
      governance.status("Moderation requires a configured Supabase project.", true);
      return;
    }
    const session = await governance.requireVerifiedSession();
    if (!session) return;
    const roles = await governance.getRoles();
    if (!roles.some((item) => item.role === "moderator" || item.role === "staff")) {
      governance.status("Moderator role required. Moderator seats are filled by election.", true);
      return;
    }
    await loadReports();
    governance.status("Moderator access verified. Every action is logged.");
  }

  init().catch((error) => governance.status(error.message || "Could not load reports.", true));
})();
