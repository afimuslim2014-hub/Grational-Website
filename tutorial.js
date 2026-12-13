(() => {
  const standard = [
    ["Video clip","Plays the selected local video. Connected blocks continue when playback ends.","Works in preview","Connect to Trim, Wait, VCA, If, or another Video clip."],
    ["Audio clip","Plays a selected local audio file and includes it in an Export block’s WebM.","Works in preview","Place before or after a Video clip; set Volume or Mute first."],
    ["Text","Draws a styled text overlay on video and exported WebM.","Works in preview","Put before Video clip and follow with Export."],
    ["Subtitle","Adds a readable text overlay to the video output.","Works in preview","Use before the video segment it captions."],
    ["Trim","Sets start/end seconds for following video and audio clips.","Works in preview","Put before Video clip or Audio clip."],
    ["Split","Plays one selected video as two segments divided at the chosen second.","Works in preview","Set a source and cut point, then continue to another block."],
    ["Merge","Plays two chosen videos one after another; Export records the combined sequence.","Works in preview","Select both sources and connect Export after it."],
    ["Transition","Applies a fade-in or wipe-in at the beginning of following video clips.","Works in preview","Place between two Video clip blocks."],
    ["Speed","Changes playback rate of following media from 0.25× to 4×.","Works in preview","Place before Video clip or Audio clip."],
    ["Volume","Sets following media audio volume from 0 to 1.","Works in preview","Use before Audio clip or Video clip."],
    ["Filter","Applies grayscale, sepia, contrast, brightness, blur, or saturation.","Works in preview","Place before Video clip and Export."],
    ["Crop","Crops following video using X/Y/width/height percentages.","Works in preview","Place before Video clip."],
    ["Rotate","Rotates following video by 0°, 90°, 180°, or 270°.","Works in preview","Place before Video clip."],
    ["Mute","Mutes audio from following video and audio clips.","Works in preview","Use before a clip that should play silently."],
    ["Fade","Fades following clips in and out over the selected duration.","Works in preview","Place before Video clip or Audio clip."],
    ["Caption","Adds a styled caption overlay to the output.","Works in preview","Place before the clip that needs a caption."],
    ["Color","Applies a selected color effect to following video clips.","Works in preview","Use with Video clip and Export."],
    ["Marker","Displays a labeled marker in the preview status while the flow runs.","Works in preview","Add between clips to label a point in the sequence."],
    ["Export","Records the flow’s rendered picture and audio as a local WebM video.","Works in preview","Place at the end; press Run preview to record the full flow."],
    ["Variable","Displays the current value of a named flow variable.","Works in preview","Use after Set variable or Counter."],
    ["Loop","Repeats the next connected media block 1–20 times.","Works in preview","Connect Loop directly to a Video clip or Audio clip."],
    ["If","Evaluates a boolean or comparison such as score > 2.","Works in preview","Connect separate media blocks to true and false outputs."],
    ["VCA","Plays its selected video, then follows its output to the next connected video.","Works in preview","Use to chain another video after a clip ends."],
    ["Wait","Pauses the flow for up to 30 seconds.","Works in preview","Connect between media clips."],
    ["Random","Chooses one of its connected outputs at random.","Works in preview","Connect up to three outputs to alternative clips."],
    ["Counter","Increments a named numeric variable each time it runs.","Works in preview","Put before If or Switch."],
    ["Switch","Routes by matching a named variable to Case 1, Case 2, or Default.","Works in preview","Connect each output to a different Video clip."],
    ["Set variable","Assigns a string or number to a named flow variable.","Works in preview","Use before Variable, If, or Switch."],
    ["Scene","Labels the current section in the preview status.","Works in preview","Use to organize larger connected sequences."],
    ["Playlist","Plays its selected local video; connect multiple Playlist blocks to build a sequence.","Works in preview","Follow with another Playlist or VCA."]
  ];

  const $ = (id) => document.getElementById(id);
  const cards = [];

  function render() {
    const query = $("search").value.trim().toLowerCase();
    for (const card of cards) {
      card.element.hidden = query && !card.searchText.includes(query);
    }
  }

  function addCards(containerId, definitions, special = false) {
    const container = $(containerId);
    definitions.forEach(([name, description, status, suggestion]) => {
      const card = document.createElement("article");
      card.className = "block-card";
      const title = document.createElement("h3");
      title.textContent = name;
      const badge = document.createElement("span");
      badge.className = "badge" + (status === "Planned" ? " planned" : "");
      badge.textContent = status;
      const body = document.createElement("p");
      body.textContent = description;
      const compatibility = document.createElement("p");
      compatibility.className = "compat";
      compatibility.textContent = `${special ? "Suggested next blocks" : "Compatibility"}: ${suggestion}`;
      card.append(title, badge, body, compatibility);
      container.appendChild(card);
      cards.push({ element: card, searchText: `${name} ${description} ${status} ${suggestion}`.toLowerCase() });
    });
  }

  const standardBlocks = standard.slice(0, 20);
  const specialBlocks = standard.slice(20);
  addCards("standardList", standardBlocks);
  addCards("specialList", specialBlocks, true);
  $("search").addEventListener("input", render);
})();
