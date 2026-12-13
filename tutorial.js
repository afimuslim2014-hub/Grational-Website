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
  const sampleCanvas = $("sampleCanvas");
  const sampleVideo = $("samplePreview");
  const makeSampleVideo = $("makeSampleVideo");
  const saveSampleVideo = $("saveSampleVideo");
  const downloadSampleVideo = $("downloadSampleVideo");
  const sampleStatus = $("sampleStatus");
  let sampleBlob = null;
  let sampleUrl = "";

  function drawSampleFrame(progress) {
    const context = sampleCanvas.getContext("2d");
    const { width, height } = sampleCanvas;
    const background = context.createLinearGradient(0, 0, width, height);
    background.addColorStop(0, "#10213f");
    background.addColorStop(1, "#3268dc");
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);

    context.fillStyle = "rgba(255,255,255,.08)";
    context.beginPath();
    context.arc(width * .86, height * .18, 110 + progress * 35, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#d6e5ff";
    context.font = "700 23px system-ui, sans-serif";
    context.fillText("GRATIONAL · QUICK TUTORIAL", 58, 76);
    context.fillStyle = "#fff";
    context.font = "800 42px system-ui, sans-serif";
    context.fillText("The best block trick", 58, 136);
    context.fillStyle = "#d6e5ff";
    context.font = "22px system-ui, sans-serif";
    context.fillText("One clip. A title. A filter. One clean export.", 58, 174);

    const labels = ["Video clip", "Text", "Filter", "Export"];
    const startX = 56;
    const boxY = 250;
    const boxWidth = 180;
    const gap = 48;
    const activeStep = Math.min(labels.length - 1, Math.floor(progress * labels.length));
    labels.forEach((label, index) => {
      const x = startX + index * (boxWidth + gap);
      if (index < labels.length - 1) {
        context.fillStyle = "#a9c5ff";
        context.fillRect(x + boxWidth + 8, boxY + 43, gap - 16, 5);
        context.beginPath();
        context.moveTo(x + boxWidth + gap - 8, boxY + 36);
        context.lineTo(x + boxWidth + gap, boxY + 45);
        context.lineTo(x + boxWidth + gap - 8, boxY + 54);
        context.fill();
      }
      context.fillStyle = index === activeStep ? "#fff" : "rgba(255,255,255,.17)";
      context.fillRect(x, boxY, boxWidth, 92);
      context.fillStyle = index === activeStep ? "#214cc2" : "#fff";
      context.font = "800 19px system-ui, sans-serif";
      context.textAlign = "center";
      context.fillText(label, x + boxWidth / 2, boxY + 54);
    });
    context.textAlign = "left";
    context.fillStyle = "#fff";
    context.font = "700 20px system-ui, sans-serif";
    const tips = [
      "Start with any video clip.",
      "Add your title before the effects.",
      "Use one filter to set the mood.",
      "Export once at the end."
    ];
    context.fillText(tips[activeStep], 58, 430);
    context.fillStyle = "rgba(255,255,255,.35)";
    context.fillRect(58, 470, width - 116, 8);
    context.fillStyle = "#fff";
    context.fillRect(58, 470, (width - 116) * progress, 8);
  }

  function setSampleStatus(message, link) {
    sampleStatus.replaceChildren(document.createTextNode(message));
    if (link) {
      const anchor = document.createElement("a");
      anchor.href = link.href;
      anchor.textContent = link.label;
      if (link.newTab) {
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
      }
      sampleStatus.append(" ", anchor);
    }
  }

  async function createSampleVideo() {
    makeSampleVideo.disabled = true;
    saveSampleVideo.disabled = true;
    downloadSampleVideo.hidden = true;
    setSampleStatus("Making your sample video…");
    sampleCanvas.hidden = false;
    sampleVideo.hidden = true;
    sampleVideo.removeAttribute("src");
    sampleVideo.load();
    if (sampleUrl) URL.revokeObjectURL(sampleUrl);
    sampleBlob = null;

    let stream;
    let recorder;
    try {
      if (!window.MediaRecorder || !sampleCanvas.captureStream) {
        throw new Error("Video recording is not supported in this browser.");
      }
      stream = sampleCanvas.captureStream(30);
      const supportedTypes = [
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm",
        "video/mp4"
      ];
      const mimeType = typeof MediaRecorder.isTypeSupported === "function"
        ? supportedTypes.find((type) => MediaRecorder.isTypeSupported(type))
        : "";
      recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      const chunks = [];
      const recorded = new Promise((resolve, reject) => {
        recorder.addEventListener("dataavailable", (event) => {
          if (event.data.size) chunks.push(event.data);
        });
        recorder.addEventListener("error", (event) => reject(event.error || new Error("The browser could not record the sample.")));
        recorder.addEventListener("stop", () => resolve(new Blob(chunks, { type: recorder.mimeType || "video/webm" })));
      });

      recorder.start(250);
      const duration = 8000;
      const startedAt = performance.now();
      const rendered = new Promise((resolve, reject) => {
        function frame(now) {
          try {
            const progress = Math.min(1, (now - startedAt) / duration);
            drawSampleFrame(progress);
            if (progress === 1) {
              if (recorder.state === "recording") recorder.stop();
              resolve();
            } else {
              requestAnimationFrame(frame);
            }
          } catch (error) {
            if (recorder.state === "recording") recorder.stop();
            reject(error);
          }
        }
        requestAnimationFrame(frame);
      });
      [sampleBlob] = await Promise.all([recorded, rendered]);
      if (!sampleBlob.size) throw new Error("The browser created an empty video. Try again.");
      sampleUrl = URL.createObjectURL(sampleBlob);
      sampleVideo.src = sampleUrl;
      sampleVideo.hidden = false;
      sampleCanvas.hidden = true;
      downloadSampleVideo.href = sampleUrl;
      downloadSampleVideo.download = `grational-best-block-trick.${sampleBlob.type.includes("mp4") ? "mp4" : "webm"}`;
      downloadSampleVideo.hidden = false;
      saveSampleVideo.disabled = false;
      setSampleStatus("Your ready-made video is ready to play.");
    } catch (error) {
      if (recorder?.state === "recording") recorder.stop();
      setSampleStatus(error.message || "Could not make the sample video.");
      sampleCanvas.hidden = false;
    } finally {
      stream?.getTracks().forEach((track) => track.stop());
      makeSampleVideo.disabled = false;
    }
  }

  async function saveSampleToLibrary() {
    saveSampleVideo.disabled = true;
    try {
      if (window.GrationalAdmissionReady && !(await window.GrationalAdmissionReady)) {
        saveSampleVideo.disabled = false;
        return;
      }
      const account = await GrationalDB.getSession();
      if (!account) {
        setSampleStatus("Sign in to save this video to your library.", {
          href: "./index.html#account",
          label: "Sign in",
          newTab: true
        });
        saveSampleVideo.disabled = false;
        return;
      }
      if (window.GrationalCheckAdmission && !(await window.GrationalCheckAdmission(account))) {
        saveSampleVideo.disabled = false;
        return;
      }
      await GrationalDB.addVideo({
        owner_id: account.id || account.user?.id,
        title: "Best Block Trick: Text + Filter + Export",
        uploader_name: account.username || account.display_name || account.email || "Grational user",
        mime_type: sampleBlob.type || "video/webm",
        blob: sampleBlob
      });
      setSampleStatus("Saved to your Grational library.", {
        href: "./index.html#videos",
        label: "Watch it"
      });
    } catch (error) {
      setSampleStatus(error.message || "Could not save this video.");
      saveSampleVideo.disabled = false;
    }
  }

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
  makeSampleVideo.addEventListener("click", createSampleVideo);
  saveSampleVideo.addEventListener("click", saveSampleToLibrary);
  drawSampleFrame(0);
})();
