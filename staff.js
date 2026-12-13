(() => {
  const governance = window.GrationalGovernance;
  const client = governance.client();
  const $ = (id) => document.getElementById(id);
  const navigation = $("sectionNav");
  let loadedSection = "";

  function record(title, detail, fields, onSubmit) {
    const article = document.createElement("article");
    article.className = "record";
    const heading = document.createElement("h3");
    heading.textContent = title;
    const info = document.createElement("p");
    info.className = "muted";
    info.textContent = detail;
    const form = document.createElement("form");
    const controls = {};
    for (const field of fields) {
      const label = document.createElement("label");
      label.textContent = field.label;
      const input = field.multiline ? document.createElement("textarea") : document.createElement("input");
      if (field.type) input.type = field.type;
      if (field.options) {
        const select = document.createElement("select");
        field.options.forEach(([value, name]) => select.add(new Option(name, value)));
        select.value = field.value;
        select.disabled = Boolean(field.disabled);
        controls[field.key] = select;
        label.appendChild(select);
      } else {
        input.value = field.value ?? "";
        input.disabled = Boolean(field.disabled);
        if (field.maxLength) input.maxLength = field.maxLength;
        controls[field.key] = input;
        label.appendChild(input);
      }
      form.appendChild(label);
    }
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = fields.every((field) => field.disabled) ? "Read-only record" : "Save audited change";
    submit.disabled = fields.every((field) => field.disabled);
    form.appendChild(submit);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        await onSubmit(controls);
        governance.status("Change saved and written to the staff audit log.");
        await loadSection(loadedSection);
      } catch (error) {
        governance.status(error.message || "Could not save this change.", true);
      } finally {
        submit.disabled = false;
      }
    });
    article.append(heading, info, form);
    return article;
  }

  function value(control, key) {
    return control[key].value;
  }

  async function renderProfiles() {
    const { data, error } = await client.from("profiles")
      .select("id,username,display_name,bio,created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    $("profiles").replaceChildren(...(data || []).map((profile) => record(
      profile.display_name || profile.username,
      `${profile.id} · joined ${governance.date(profile.created_at)}`,
      [
        { key: "username", label: "Username", value: profile.username, maxLength: 32 },
        { key: "display_name", label: "Display name", value: profile.display_name, maxLength: 80 },
        { key: "bio", label: "Bio", value: profile.bio, multiline: true, maxLength: 1000 }
      ],
      async (controls) => {
        const { error: saveError } = await client.rpc("staff_update_profile", {
          p_user_id: profile.id,
          p_username: value(controls, "username").trim(),
          p_display_name: value(controls, "display_name").trim(),
          p_bio: value(controls, "bio").trim()
        });
        if (saveError) throw saveError;
      }
    )));
    if (!data?.length) $("profiles").textContent = "No profiles found.";
  }

  async function renderVideos() {
    const { data, error } = await client.from("videos")
      .select("id,owner_id,title,uploader_name,mime_type,is_removed,created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    $("videos").replaceChildren(...(data || []).map((video) => record(
      video.title,
      `Video #${video.id} · account ${video.owner_id} · ${video.mime_type}${video.is_removed ? " · removed" : ""}`,
      [
        { key: "title", label: "Title", value: video.title, maxLength: 160 },
        { key: "uploader_name", label: "Uploader display name", value: video.uploader_name, maxLength: 80 }
      ],
      async (controls) => {
        const { error: saveError } = await client.rpc("staff_update_video", {
          p_video_id: video.id,
          p_title: value(controls, "title").trim(),
          p_uploader_name: value(controls, "uploader_name").trim()
        });
        if (saveError) throw saveError;
      }
    )));
    if (!data?.length) $("videos").textContent = "No video records found.";
  }

  async function renderReports() {
    const { data, error } = await client.from("video_reports")
      .select("id,video_id,reporter_id,reason,status,moderator_notes,created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    $("reports").replaceChildren(...(data || []).map((report) => record(
      `Report #${report.id} · video #${report.video_id}`,
      `${report.reason} · reported ${governance.date(report.created_at)}`,
      [
        { key: "status", label: "Status", value: report.status, options: [
          ["pending", "Pending"], ["in_review", "In review"], ["processing", "Processing (wait 15 minutes before resetting)"],
          ["resolved", "Resolved"], ["dismissed", "Dismissed"]
        ] },
        { key: "notes", label: "Staff notes", value: report.moderator_notes, multiline: true, maxLength: 2000 }
      ],
      async (controls) => {
        const { error: saveError } = await client.rpc("staff_update_report", {
          p_report_id: report.id,
          p_status: value(controls, "status"),
          p_notes: value(controls, "notes").trim()
        });
        if (saveError) throw saveError;
      }
    )));
    if (!data?.length) $("reports").textContent = "No reports found.";
  }

  async function renderElections() {
    const { data, error } = await client.from("elections")
      .select("id,role,election_type,status,nominations_end_at,voting_start_at,voting_end_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    $("elections").replaceChildren(...(data || []).map((election) => record(
      `${election.role} · ${election.election_type} election · ${election.status}`,
      `Election ${election.id}. Changes to dates are audited.`,
      [
        { key: "nominations_end_at", label: "Nominations end", type: "datetime-local", value: localDateTime(election.nominations_end_at), disabled: !["nominations", "voting"].includes(election.status) },
        { key: "voting_start_at", label: "Voting starts", type: "datetime-local", value: localDateTime(election.voting_start_at), disabled: !["nominations", "voting"].includes(election.status) },
        { key: "voting_end_at", label: "Voting ends", type: "datetime-local", value: localDateTime(election.voting_end_at), disabled: !["nominations", "voting"].includes(election.status) }
      ],
      async (controls) => {
        const { error: saveError } = await client.rpc("staff_update_election", {
          p_election_id: election.id,
          p_nominations_end_at: new Date(value(controls, "nominations_end_at")).toISOString(),
          p_voting_start_at: new Date(value(controls, "voting_start_at")).toISOString(),
          p_voting_end_at: new Date(value(controls, "voting_end_at")).toISOString()
        });
        if (saveError) throw saveError;
      }
    )));
    if (!data?.length) $("elections").textContent = "No election records found.";
  }

  function localDateTime(value) {
    const date = new Date(value);
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 16);
  }

  async function renderAudit() {
    const { data, error } = await client.from("staff_audit_log")
      .select("id,actor_id,table_name,record_id,before_data,after_data,created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    const entries = (data || []).map((entry) => {
      const article = document.createElement("article");
      article.className = "record";
      const heading = document.createElement("strong");
      heading.textContent = `${entry.table_name} record ${entry.record_id} · ${governance.date(entry.created_at)}`;
      const actor = document.createElement("p");
      actor.className = "muted";
      actor.textContent = `Staff account ${entry.actor_id}`;
      const detail = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = "Before and after";
      const before = document.createElement("pre");
      before.textContent = JSON.stringify(entry.before_data, null, 2);
      const after = document.createElement("pre");
      after.textContent = JSON.stringify(entry.after_data, null, 2);
      detail.append(summary, before, after);
      article.append(heading, actor, detail);
      return article;
    });
    $("audit").replaceChildren(...entries);
    if (!data?.length) $("audit").textContent = "No staff edits have been recorded.";
  }

  const loaders = {
    profiles: renderProfiles,
    videos: renderVideos,
    reports: renderReports,
    elections: renderElections,
    audit: renderAudit
  };

  async function loadSection(name) {
    loadedSection = name;
    document.querySelectorAll("[data-section]").forEach((button) => {
      button.classList.toggle("active", button.dataset.section === name);
    });
    document.querySelectorAll("[data-panel]").forEach((panel) => {
      panel.classList.toggle("active", panel.dataset.panel === name);
    });
    await loaders[name]();
  }

  navigation.addEventListener("click", (event) => {
    const button = event.target.closest("[data-section]");
    if (button) loadSection(button.dataset.section).catch((error) => governance.status(error.message, true));
  });

  async function init() {
    if (!client || !window.GrationalCloudMode) {
      governance.status("The staff database needs a configured Supabase project.", true);
      return;
    }
    const session = await governance.requireVerifiedSession();
    if (!session) return;
    const roles = await governance.getRoles();
    if (!roles.some((item) => item.role === "staff")) {
      governance.status("Staff role required. Staff seats are filled by election.", true);
      return;
    }
    navigation.hidden = false;
    await loadSection("profiles");
    governance.status("Staff access verified. Use the record forms below; every supported edit is audited.");
  }

  init().catch((error) => governance.status(error.message || "Could not load the staff database.", true));
})();
