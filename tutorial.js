(() => {
  const standard = [
    ["Video clip","Plays a selected local video when the flow reaches it.","Works in preview","Connect to Wait, VCA, If, Loop, or another Video clip."],
    ["Audio clip","Audio-only media slot; audio rendering is not implemented yet.","Planned","Designed for soundtrack or narration under video."],
    ["Text","Text overlay placeholder; it does not render in video preview yet.","Planned","Pair with Video clip and a future Caption or Export block."],
    ["Subtitle","Subtitle track placeholder; subtitle rendering is not implemented yet.","Planned","Pair with Video clip and Caption."],
    ["Trim","Trim controls are planned; this block currently passes through.","Planned","Use before Split or Merge in a future editing chain."],
    ["Split","Split-point editing is planned; no media is changed yet.","Planned","Pair with Trim, then arrange both clips."],
    ["Merge","Merge rendering is planned; no combined file is created yet.","Planned","Use after two Video clip blocks."],
    ["Transition","Transition effects are planned; no effect is rendered yet.","Planned","Place between two video segments."],
    ["Speed","Playback-speed editing is planned; it does not change the preview clip yet.","Planned","Use with Video clip before Export."],
    ["Volume","Volume control is planned; it does not alter audio yet.","Planned","Use with Audio clip or Video clip."],
    ["Filter","Visual filters are planned.","Planned","Apply to a Video clip before Export."],
    ["Crop","Cropping is planned; frame dimensions stay unchanged.","Planned","Use with Video clip before a transition."],
    ["Rotate","Rotation is planned; the preview orientation stays unchanged.","Planned","Use with portrait or sideways footage."],
    ["Mute","Mute control is planned; audio is unchanged.","Planned","Use with Video clip when narration is separate."],
    ["Fade","Fade effects are planned.","Planned","Place near the start or end of a Video clip."],
    ["Caption","Caption rendering is planned.","Planned","Use with Text or Subtitle."],
    ["Color","Color correction is planned.","Planned","Use with Filter and Video clip."],
    ["Marker","Timeline markers are planned; they do not affect playback.","Planned","Use to note important edit points."],
    ["Export","Final-file export from the video editor is planned. Use Animation Maker to export WebM clips today.","Planned","Place at the end of a completed edit."],
    ["Variable","Variables are planned; preview does not store or evaluate them yet.","Planned","Designed for Set variable and If."],
    ["Loop","Repeats the next connected video clip; repetitions are capped at 20.","Works in preview","Connect to Video clip, then continue from that clip’s output."],
    ["If","Branches on true/yes/1 versus other values in its condition field.","Works in preview","Connect separate Video clip blocks to the true and false outputs."],
    ["VCA","Plays its selected video when execution reaches the block; chain another video after it.","Works in preview","Use after a Video clip to play another clip in sequence."],
    ["Wait","Pauses execution for the configured number of seconds.","Works in preview","Connect between Video clip blocks."],
    ["Random","Random choice logic is planned; preview does not choose a branch yet.","Planned","Designed to select between multiple connected clips."],
    ["Counter","Counter logic is planned; the value is not evaluated yet.","Planned","Designed for Loop and If conditions."],
    ["Switch","Multi-way branching is planned; preview does not select a case yet.","Planned","Designed to branch into several Video clip blocks."],
    ["Set variable","Variable assignment is planned; preview does not store values yet.","Planned","Use before an If or Switch block."],
    ["Scene","Scene grouping is planned; preview currently passes through it.","Planned","Use to organize a sequence of clips."],
    ["Playlist","Plays its selected local video as a clip; playlist sequencing is planned.","Works in preview","Connect playlist clips in sequence or follow one with VCA."]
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
