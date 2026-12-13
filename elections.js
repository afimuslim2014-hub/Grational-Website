(() => {
  const governance = window.GrationalGovernance;
  const client = governance.client();
  const $ = (id) => document.getElementById(id);
  let session = null;
  let eligible = false;
  let staff = false;

  function makeButton(text, callback) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await callback();
      } catch (error) {
        governance.status(error.message || "Owner election action failed.", true);
      } finally {
        button.disabled = false;
      }
    });
    return button;
  }

  function seatCard(item) {
    const card = document.createElement("article");
    card.className = "seat-card";
    const title = document.createElement("strong");
    title.textContent = item.role === "moderator" ? "Moderators" : "Staff";
    const detail = document.createElement("p");
    detail.textContent = `${item.active_seats} / ${item.seat_limit} seats · election trigger at ${item.election_threshold}`;
    card.append(title, detail);
    return card;
  }

  async function getCandidates(electionId) {
    const { data: candidates, error } = await client
      .from("election_candidates")
      .select("id,user_id,statement,nominated_at")
      .eq("election_id", electionId)
      .order("nominated_at");
    if (error) throw error;
    if (!candidates?.length) return [];
    const ids = [...new Set(candidates.map((candidate) => candidate.user_id))];
    const { data: profiles, error: profileError } = await client
      .from("profiles")
      .select("id,username,display_name")
      .in("id", ids);
    if (profileError) throw profileError;
    const profileById = new Map((profiles || []).map((profile) => [profile.id, profile]));
    return candidates.map((candidate) => ({
      ...candidate,
      profile: profileById.get(candidate.user_id)
    }));
  }

  async function renderElection(election) {
    const section = document.createElement("article");
    section.className = "card";
    const title = document.createElement("h3");
    title.textContent = `${election.role === "moderator" ? "Moderator" : "Staff"} election · ${election.election_type === "cycle" ? "regular cycle" : "vacancy"}`;
    const phase = document.createElement("p");
    if (election.status === "nominations") {
      phase.textContent = `Nominations close ${governance.date(election.nominations_end_at)}. Voting opens ${governance.date(election.voting_start_at)}.`;
    } else {
      phase.textContent = `Voting closes ${governance.date(election.voting_end_at)}. The ballot is private; results appear after closing.`;
    }
    section.append(title, phase);

    const candidates = await getCandidates(election.id);
    if (!candidates.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "No candidates yet.";
      section.appendChild(empty);
    }
    if (election.status === "nominations" && eligible && !candidates.some((candidate) => candidate.user_id === session.user.id)) {
      const form = document.createElement("form");
      const statement = document.createElement("textarea");
      statement.maxLength = 1000;
      statement.placeholder = "Candidate statement (optional, up to 1000 characters)";
      const submit = document.createElement("button");
      submit.type = "submit";
      submit.textContent = "Nominate myself";
      form.append(statement, submit);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        submit.disabled = true;
        const { error } = await client.rpc("nominate_for_election", {
          p_election_id: election.id,
          p_statement: statement.value.trim()
        });
        if (error) governance.status(error.message, true);
        else await refresh();
        submit.disabled = false;
      });
      section.appendChild(form);
    }

    let hasVoted = false;
    if (election.status === "voting" && eligible) {
      const { data, error } = await client.rpc("has_voted_in_election", { p_election_id: election.id });
      if (error) throw error;
      hasVoted = data;
    }
    candidates.forEach((candidate) => {
      const row = document.createElement("div");
      row.className = "candidate";
      const details = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = candidate.profile?.display_name || candidate.profile?.username || "Candidate";
      const username = document.createElement("div");
      username.className = "small muted";
      username.textContent = candidate.profile?.username ? `@${candidate.profile.username}` : "";
      const statement = document.createElement("p");
      statement.textContent = candidate.statement || "No statement provided.";
      details.append(name, username, statement);
      row.appendChild(details);
      if (election.status === "voting" && eligible && !hasVoted) {
        const vote = document.createElement("button");
        vote.type = "button";
        vote.textContent = "Vote for candidate";
        vote.addEventListener("click", async () => {
          if (!window.confirm(`Vote for ${name.textContent}? You cannot change your vote.`)) return;
          vote.disabled = true;
          const { error } = await client.rpc("cast_election_vote", {
            p_election_id: election.id,
            p_candidate_id: candidate.id
          });
          if (error) governance.status(error.message, true);
          else await refresh();
          vote.disabled = false;
        });
        row.appendChild(vote);
      }
      section.appendChild(row);
    });
    if (election.status === "voting" && eligible && hasVoted) {
      const voted = document.createElement("p");
      voted.className = "muted";
      voted.textContent = "Your ballot has been recorded.";
      section.appendChild(voted);
    }
    return section;
  }

  async function renderResults() {
    const resultsContainer = $("recentResults");
    resultsContainer.replaceChildren();
    const { data: elections, error } = await client
      .from("elections")
      .select("id,role,election_type,closed_at")
      .eq("status", "closed")
      .order("closed_at", { ascending: false })
      .limit(6);
    if (error) throw error;
    if (!elections?.length) {
      resultsContainer.textContent = "No elections have closed yet.";
      return;
    }
    for (const election of elections) {
      const { data: results, error: resultsError } = await client.rpc("election_results", {
        p_election_id: election.id
      });
      if (resultsError) throw resultsError;
      const card = document.createElement("article");
      card.className = "seat-card";
      const heading = document.createElement("strong");
      heading.textContent = `${election.role} election · closed ${governance.date(election.closed_at)}`;
      card.appendChild(heading);
      const list = document.createElement("ol");
      (results || []).forEach((result) => {
        const item = document.createElement("li");
        item.textContent = `${result.username} — ${result.votes} vote(s)${result.elected ? " · elected" : ""}`;
        list.appendChild(item);
      });
      card.appendChild(list);
      resultsContainer.appendChild(card);
    }
  }

  async function renderOwnerGovernance() {
    const panel = $("ownerGovernance");
    panel.hidden = !staff;
    if (!staff) return;

    const { data, error } = await client.rpc("owner_governance_status");
    if (error) throw error;
    const controls = $("ownerControls");
    controls.replaceChildren();
    $("ownerStatus").textContent = data.owner
      ? `Current Owner: @${data.owner.username}.`
      : "There is no active Owner; the staff election will choose a replacement.";

    const recall = data.recall;
    if (!data.owner && recall?.status === "replacement") {
      $("ownerStatus").textContent = "The Owner was recalled. A staff-only election is selecting a replacement.";
    }

    if (recall?.status === "open") {
      const ballotInfo = document.createElement("p");
      ballotInfo.textContent = `Recall ballot: ${recall.yes_votes} yes, ${recall.no_votes} no. Ten yes votes are needed by ${governance.date(recall.voting_ends_at)}.`;
      controls.appendChild(ballotInfo);
      if (eligible && !recall.has_voted) {
        controls.append(
          makeButton("Vote to remove Owner", async () => {
            if (!window.confirm("Vote to remove the current Owner? Ten staff yes votes will start a replacement election.")) return;
            const { data: result, error: voteError } = await client.rpc("cast_owner_recall_vote", {
              p_ballot_id: recall.id,
              p_support_removal: true
            });
            if (voteError) throw voteError;
            governance.status(result === "recalled" ? "Ten yes votes reached. The Owner is recalled and the staff replacement election is open." : "Your recall vote was recorded.");
            await refresh();
          }),
          makeButton("Vote to keep Owner", async () => {
            const { error: voteError } = await client.rpc("cast_owner_recall_vote", {
              p_ballot_id: recall.id,
              p_support_removal: false
            });
            if (voteError) throw voteError;
            governance.status("Your recall vote was recorded.");
            await refresh();
          })
        );
      } else if (eligible) {
        const voted = document.createElement("p");
        voted.textContent = "You have voted in this recall ballot.";
        controls.appendChild(voted);
      }
    } else if (data.owner && eligible) {
      controls.appendChild(makeButton(
        recall?.status === "expired" ? "Open a new Owner recall ballot" : "Open an Owner recall ballot",
        async () => {
          if (!window.confirm("Open a five-week staff ballot on recalling the current Owner?")) return;
          const { error: startError } = await client.rpc("staff_start_owner_recall");
          if (startError) throw startError;
          governance.status("Owner recall ballot opened.");
          await refresh();
        }
      ));
      if (recall?.status === "closed") {
        const previous = document.createElement("p");
        previous.textContent = "The previous recall ballot reached its threshold and the replacement election is complete.";
        controls.appendChild(previous);
      } else if (recall?.status === "expired") {
        const previous = document.createElement("p");
        previous.textContent = "The previous recall ballot ended without ten yes votes. The Owner remains in office.";
        controls.appendChild(previous);
      }
    }

    const election = data.election;
    if (!election || election.status === "closed") {
      return;
    }

    const electionInfo = document.createElement("p");
    electionInfo.textContent = election.status === "nominations"
      ? `Owner election nominations close ${governance.date(election.nominations_end_at)}.`
      : `Owner election voting closes ${governance.date(election.voting_end_at)}.`;
    controls.appendChild(electionInfo);
    if (election.status === "nominations" && eligible && !election.candidates.some((candidate) => candidate.user_id === session.user.id)) {
      const form = document.createElement("form");
      const statement = document.createElement("textarea");
      statement.maxLength = 1000;
      statement.placeholder = "Owner candidate statement (optional)";
      const nominate = document.createElement("button");
      nominate.type = "submit";
      nominate.textContent = "Nominate myself";
      form.append(statement, nominate);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        nominate.disabled = true;
        try {
          const { error: nominationError } = await client.rpc("nominate_for_owner_election", {
            p_election_id: election.id,
            p_statement: statement.value.trim()
          });
          if (nominationError) throw nominationError;
          governance.status("Owner candidacy recorded.");
          await refresh();
        } catch (error) {
          governance.status(error.message || "Could not nominate for Owner.", true);
        } finally {
          nominate.disabled = false;
        }
      });
      controls.appendChild(form);
    }

    for (const candidate of election.candidates || []) {
      const row = document.createElement("p");
      row.textContent = `@${candidate.username}: ${candidate.statement || "No statement."}`;
      if (election.status === "voting" && eligible && !election.has_voted) {
        row.appendChild(document.createTextNode(" "));
        row.appendChild(makeButton(`Vote for @${candidate.username}`, async () => {
          const { error: voteError } = await client.rpc("cast_owner_election_vote", {
            p_election_id: election.id,
            p_candidate_id: candidate.id
          });
          if (voteError) throw voteError;
          governance.status("Your Owner election vote was recorded.");
          await refresh();
        }));
      }
      if (election.status === "closed" && candidate.votes !== null) {
        row.appendChild(document.createTextNode(` · ${candidate.votes} vote(s)`));
      }
      controls.appendChild(row);
    }
    if (election.status === "voting" && eligible && election.has_voted) {
      const voted = document.createElement("p");
      voted.textContent = "You have voted in this Owner election.";
      controls.appendChild(voted);
    }
  }

  async function refresh() {
    const { data: counts, error: countError } = await client.rpc("role_seat_counts");
    if (countError) throw countError;
    $("seatCounts").replaceChildren(...(counts || []).map(seatCard));
    const { data: elections, error } = await client
      .from("elections")
      .select("*")
      .in("status", ["nominations", "voting"])
      .order("created_at", { ascending: true });
    if (error) throw error;
    const container = $("openElections");
    container.replaceChildren();
    if (!elections?.length) {
      container.textContent = "The first elections open when 10 verified, active accounts exist, or the initial setup Owner starts them. Later elections follow the three-month schedule and seat triggers.";
    } else {
      for (const election of elections) container.appendChild(await renderElection(election));
    }
    await renderResults();
    await renderOwnerGovernance();
    if (eligible) governance.status("You can nominate during the nomination period and vote once in each open election.");
    else if (!session) governance.status("Sign in with a verified Grational account to nominate or vote. ", true);
    else governance.status("Verify your email and keep your account in good standing to participate.", true);
    if (!session) {
      const link = document.createElement("a");
      link.href = "./index.html#account";
      link.textContent = "Open account sign-in";
      $("pageStatus").appendChild(link);
    }
  }

  async function init() {
    if (!window.GrationalCloudMode || !client) {
      governance.status("Shared elections need Supabase. Configure supabase-config.js and apply the database migration.", true);
      return;
    }
    if (window.GrationalAdmissionReady && !(await window.GrationalAdmissionReady)) return;
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    session = data.session;
    let isOwner = false;
    let electionsExist = false;
    if (session) {
      const roles = await governance.getRoles();
      staff = roles.some((item) => item.role === "staff");
      const { data: ownerStatus, error: ownerError } = await client.rpc("current_user_is_bootstrap_owner");
      if (ownerError) throw ownerError;
      isOwner = ownerStatus;
      const { data: existingElections, error: electionsError } = await client
        .from("elections").select("id").limit(1);
      if (electionsError) throw electionsError;
      electionsExist = Boolean(existingElections?.length);
    }
    eligible = Boolean(session?.user?.email_confirmed_at);
    if (eligible) {
      const { data: valid, error: validationError } = await client.rpc("current_session_is_valid");
      if (validationError) throw validationError;
      eligible = Boolean(valid);
    }
    $("ownerStartElections").hidden = !isOwner || !eligible || electionsExist;
    await refresh();
  }

  $("ownerStartElections").addEventListener("click", async () => {
    const button = $("ownerStartElections");
    if (!window.confirm("Start the first moderator and staff elections now?")) return;
    button.disabled = true;
    try {
      const { data, error } = await client.rpc("owner_start_initial_elections");
      if (error) throw error;
      if (!data) throw new Error("Could not start the first elections.");
      await refresh();
      governance.status("The first elections are open.");
    } catch (error) {
      governance.status(error.message || "Could not start the first elections.", true);
    } finally {
      button.disabled = false;
    }
  });

  init().catch((error) => governance.status(error.message || "Could not load elections.", true));
})();
