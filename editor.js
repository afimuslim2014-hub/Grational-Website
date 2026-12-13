(() => {
  const standard = [
    ["Video clip","video"],["Audio clip","audio"],["Text","text"],["Subtitle","subtitle"],
    ["Trim","trim"],["Split","split"],["Merge","merge"],["Transition","transition"],
    ["Speed","speed"],["Volume","volume"],["Filter","filter"],["Crop","crop"],
    ["Rotate","rotate"],["Mute","mute"],["Fade","fade"],["Caption","caption"],
    ["Color","color"],["Marker","marker"],["Export","export"],["Variable","variable"]
  ];
  const special = [
    ["Loop","loop"],["If","if"],["VCA","vca"],["Wait","wait"],["Random","random"],
    ["Counter","counter"],["Switch","switch"],["Set variable","set"],["Scene","scene"],["Playlist","playlist"]
  ];

  const $ = (id) => document.getElementById(id);
  const nodes = [];
  const connections = [];
  let selectedId = null;
  let projectId = null;
  let nextPosition = 24;
  let session = null;
  let pendingConnection = null;
  let snapToGrid = true;
  const mediaUrls = new Map();
  let audioMixer = null;
  let renderFrameId = 0;
  let isRendering = false;
  let renderState = null;

  function createPalette(containerId, items, specialFlag) {
    const container = $(containerId);
    items.forEach(([label, type]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "block" + (specialFlag ? " special" : "");
      button.textContent = label;
      button.addEventListener("click", () => addNode(type, label));
      container.appendChild(button);
    });
  }

  function addNode(type, title) {
    const node = {
      id: crypto.randomUUID(),
      type,
      title,
      x: nextPosition,
      y: 35 + (nodes.length % 3) * 82,
      config: {
        value: "", speed: 1, duration: 2, targetMediaId: "", repeats: 2, condition: "",
        trimStart: 0, trimEnd: "", splitAt: 2, sourceA: "", sourceB: "",
        text: "Text overlay", color: "#ffffff", fontSize: 48, x: 50, y: 80,
        volume: 1, filter: "none", cropX: 0, cropY: 0, cropWidth: 100, cropHeight: 100,
        rotation: 0, fadeDuration: 1, variableName: "score", variableValue: "1",
        caseOne: "1", caseTwo: "2", sceneName: "Scene 1", transition: "fade"
      }
    };
    nextPosition += 170;
    if (nextPosition > 780) nextPosition = 24;
    nodes.push(node);
    selectedId = node.id;
    renderNodes();
    refreshInspector();
    if ($("palette").classList.contains("open")) closeDrawers();
  }

  function renderWires(svg, width, height) {
    const namespace = "http://www.w3.org/2000/svg";
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    connections.forEach((connection) => {
      const from = nodes.find((node) => node.id === connection.from);
      const to = nodes.find((node) => node.id === connection.to);
      if (!from || !to) return;
      const startX = from.x + 150;
      const outputOffset = {
        true: 20, false: 51, case1: 18, case2: 35, default: 52,
        choice1: 18, choice2: 35, choice3: 52
      }[connection.port] || 35;
      const startY = from.y + outputOffset;
      const endX = to.x;
      const endY = to.y + 35;
      const curve = Math.max(40, Math.abs(endX - startX) / 2);
      const path = document.createElementNS(namespace, "path");
      path.setAttribute("d", `M ${startX} ${startY} C ${startX + curve} ${startY}, ${endX - curve} ${endY}, ${endX} ${endY}`);
      svg.appendChild(path);
    });
  }

  function connectPort(node, direction, port = "next") {
    if (direction === "out") {
      pendingConnection = { from: node.id, port };
      $("previewStatus").textContent = `Choose an input block for ${node.title}`;
      renderNodes();
      return;
    }
    if (!pendingConnection || pendingConnection.from === node.id) return;
    const exists = connections.some((connection) => connection.from === pendingConnection.from && connection.to === node.id && connection.port === pendingConnection.port);
    if (!exists) connections.push({ ...pendingConnection, to: node.id });
    pendingConnection = null;
    $("previewStatus").textContent = "Blocks connected";
    renderNodes();
  }

  function renderNodes() {
    const canvas = $("nodeCanvas");
    canvas.replaceChildren();
    const width = Math.max(canvas.parentElement.clientWidth, ...nodes.map((node) => node.x + 220), 600);
    const height = Math.max(340, ...nodes.map((node) => node.y + 120));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.id = "wires";
    svg.setAttribute("aria-hidden", "true");
    canvas.appendChild(svg);
    renderWires(svg, width, height);
    nodes.forEach((node) => {
      const element = document.createElement("div");
      element.className = "node" + (special.some(([, type]) => type === node.type) ? " special" : "") + (node.id === selectedId ? " selected" : "");
      element.style.left = node.x + "px";
      element.style.top = node.y + "px";
      element.dataset.id = node.id;
      const title = document.createElement("div");
      title.className = "node-title";
      title.textContent = node.title;
      const meta = document.createElement("div");
      meta.className = "node-meta";
      meta.textContent = node.type === "vca" ? "Chain another video" : node.type === "loop" ? `${node.config.repeats} repeats` : node.config.value || "No settings";
      element.append(title, meta);
      const input = document.createElement("button");
      input.type = "button";
      input.className = "port in";
      input.setAttribute("aria-label", `Connect into ${node.title}`);
      input.title = "Input";
      input.addEventListener("pointerdown", (event) => event.stopPropagation());
      input.addEventListener("click", (event) => {
        event.stopPropagation();
        connectPort(node, "in");
      });
      element.appendChild(input);
      const outputPorts = node.type === "if"
        ? [["true", "true"], ["false", "false"]]
        : node.type === "switch"
          ? [["case1", "case1"], ["case2", "case2"], ["default", "default"]]
          : node.type === "random"
            ? [["choice1", "choice1"], ["choice2", "choice2"], ["choice3", "choice3"]]
            : [["next", "out"]];
      outputPorts.forEach(([port, className]) => {
        const output = document.createElement("button");
        output.type = "button";
        output.className = `port out ${className} ${pendingConnection?.from === node.id && pendingConnection.port === port ? "pending" : ""}`;
        output.setAttribute("aria-label", `${port} output from ${node.title}`);
        output.title = port === "next" ? "Output" : port === "true" ? "True output" : "False output";
        output.addEventListener("pointerdown", (event) => event.stopPropagation());
        output.addEventListener("click", (event) => {
          event.stopPropagation();
          connectPort(node, "out", port);
        });
        element.appendChild(output);
      });
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        selectedId = node.id;
        renderNodes();
        refreshInspector();
      });
      makeDraggable(element, node);
      canvas.appendChild(element);
    });
  }

  function makeDraggable(element, node) {
    let drag = null;
    element.addEventListener("pointerdown", (event) => {
      if (event.target.closest(".port")) return;
      drag = { x: event.clientX, y: event.clientY, nodeX: node.x, nodeY: node.y };
      element.setPointerCapture(event.pointerId);
    });
    element.addEventListener("pointermove", (event) => {
      if (!drag) return;
      const step = snapToGrid ? 24 : 1;
      node.x = Math.max(0, Math.round((drag.nodeX + event.clientX - drag.x) / step) * step);
      node.y = Math.max(0, Math.round((drag.nodeY + event.clientY - drag.y) / step) * step);
      element.style.left = node.x + "px";
      element.style.top = node.y + "px";
      const svg = $("wires");
      if (svg) renderWires(svg, Number(svg.getAttribute("width")), Number(svg.getAttribute("height")));
    });
    element.addEventListener("pointerup", () => { drag = null; });
  }

  async function renderInspector() {
    const inspector = $("inspector");
    const selectedNodeId = selectedId;
    const node = nodes.find((item) => item.id === selectedNodeId);
    if (!node) {
      inspector.innerHTML = '<p class="empty-inspector">Select a block to edit its settings. Drag blocks around the canvas to organize your sequence.</p>';
      return;
    }

    const videos = await GrationalDB.listVideos();
    if (selectedId !== selectedNodeId) return;
    const makeOptions = (kind, selected) => {
      const assets = videos.filter((asset) => {
        if (asset.owner_id !== session?.id) return false;
        const isAudio = (asset.mime_type || asset.blob?.type || "").startsWith("audio/");
        return kind === "any" || (kind === "audio" ? isAudio : !isAudio);
      });
      return `<option value="">Choose ${window.GrationalCloudMode ? "Grational" : "local"} ${kind === "audio" ? "audio" : "video"}</option>` + assets
        .map((asset) => `<option value="${asset.id}" ${String(selected) === String(asset.id) ? "selected" : ""}>${escapeHtml(asset.title || "Untitled")}</option>`)
        .join("");
    };
    const field = (label, key, type = "text", value = node.config[key], attributes = "") =>
      `<label>${label}<input data-config="${key}" type="${type}" value="${escapeHtml(value ?? "")}" ${attributes}></label>`;
    const select = (label, key, options) => `<label>${label}<select data-config="${key}">${options}</select></label>`;
    const media = (label = "Video source", kind = "video", key = "targetMediaId") =>
      select(label, key, makeOptions(kind, node.config[key]));
    let controls = "";

    switch (node.type) {
      case "video":
      case "vca":
      case "playlist":
        controls += media(node.type === "vca" ? "Next video" : "Video source");
        break;
      case "audio":
        controls += media("Audio source", "audio");
        break;
      case "trim":
        controls += field("Start (seconds)", "trimStart", "number", node.config.trimStart, 'min="0" step="0.1"');
        controls += field("End (seconds, blank = end)", "trimEnd", "number", node.config.trimEnd, 'min="0.1" step="0.1"');
        break;
      case "split":
        controls += media("Video to split");
        controls += field("Split at (seconds)", "splitAt", "number", node.config.splitAt, 'min="0.1" step="0.1"');
        break;
      case "merge":
        controls += media("First video", "video", "sourceA");
        controls += media("Second video", "video", "sourceB");
        break;
      case "text":
      case "subtitle":
      case "caption":
        controls += `<label>Text<textarea data-config="text">${escapeHtml(node.config.text)}</textarea></label>`;
        controls += field("Text color", "color", "color");
        controls += field("Font size (px)", "fontSize", "number", node.config.fontSize, 'min="8" max="180"');
        controls += field("Horizontal position (%)", "x", "number", node.config.x, 'min="0" max="100"');
        controls += field("Vertical position (%)", "y", "number", node.config.y, 'min="0" max="100"');
        break;
      case "transition":
        controls += select("Transition", "transition", `<option value="fade">Fade through black</option><option value="wipe">Wipe</option>`);
        controls += field("Duration (seconds)", "duration", "number", node.config.duration, 'min="0.1" max="5" step="0.1"');
        break;
      case "speed":
        controls += field("Playback speed", "speed", "number", node.config.speed, 'min="0.25" max="4" step="0.25"');
        break;
      case "volume":
        controls += field("Volume (0–1)", "volume", "number", node.config.volume, 'min="0" max="1" step="0.05"');
        break;
      case "filter":
      case "color":
        controls += select("Effect", "filter", `<option value="none">None</option><option value="grayscale(1)">Grayscale</option><option value="sepia(1)">Sepia</option><option value="contrast(1.3)">High contrast</option><option value="brightness(1.2)">Brighten</option><option value="blur(2px)">Soft blur</option><option value="saturate(1.6)">Boost color</option>`);
        break;
      case "crop":
        controls += field("Crop X (%)", "cropX", "number", node.config.cropX, 'min="0" max="90"');
        controls += field("Crop Y (%)", "cropY", "number", node.config.cropY, 'min="0" max="90"');
        controls += field("Width (%)", "cropWidth", "number", node.config.cropWidth, 'min="10" max="100"');
        controls += field("Height (%)", "cropHeight", "number", node.config.cropHeight, 'min="10" max="100"');
        break;
      case "rotate":
        controls += select("Rotation", "rotation", `<option value="0">0°</option><option value="90">90°</option><option value="180">180°</option><option value="270">270°</option>`);
        break;
      case "fade":
        controls += field("Fade duration (seconds)", "fadeDuration", "number", node.config.fadeDuration, 'min="0.1" max="5" step="0.1"');
        break;
      case "marker":
        controls += field("Marker label", "value", "text", node.config.value || "Marker");
        break;
      case "export":
        controls += field("Export title", "value", "text", node.config.value || $("projectName").value);
        break;
      case "variable":
      case "counter":
        controls += field("Variable name", "variableName");
        if (node.type === "counter") controls += field("Increment by", "variableValue", "number", node.config.variableValue, 'step="1"');
        break;
      case "set":
        controls += field("Variable name", "variableName");
        controls += field("Value", "variableValue");
        break;
      case "if":
        controls += field("Condition (e.g. score > 2)", "condition", "text", node.config.condition);
        break;
      case "switch":
        controls += field("Variable name", "variableName");
        controls += field("Case 1 value", "caseOne");
        controls += field("Case 2 value", "caseTwo");
        break;
      case "loop":
        controls += field("Repeats (1–20)", "repeats", "number", node.config.repeats, 'min="1" max="20"');
        break;
      case "wait":
        controls += field("Wait (seconds)", "duration", "number", node.config.duration, 'min="0" max="30" step="0.1"');
        break;
      case "scene":
        controls += field("Scene name", "sceneName");
        break;
    }

    inspector.innerHTML = `
      <label>Name<input data-title value="${escapeHtml(node.title)}"></label>
      ${controls}
      <button id="deleteNode" class="btn" type="button">Delete block</button>
    `;

    inspector.querySelector("[data-title]").addEventListener("input", (event) => {
      node.title = event.target.value;
      renderNodes();
    });
    inspector.querySelectorAll("[data-config]").forEach((input) => {
      const update = () => {
        const key = input.dataset.config;
        node.config[key] = input.type === "number" ? Number(input.value) : input.value;
        if (key === "text" || key === "variableValue" || key === "sceneName") node.config.value = input.value;
        if (["repeats","splitAt","fontSize","cropWidth","cropHeight","fadeDuration"].includes(key)) renderNodes();
      };
      input.addEventListener(input.tagName === "SELECT" ? "change" : "input", update);
    });
    $("deleteNode").addEventListener("click", () => {
      const index = nodes.findIndex((item) => item.id === selectedId);
      if (index >= 0) nodes.splice(index, 1);
      for (let connectionIndex = connections.length - 1; connectionIndex >= 0; connectionIndex--) {
        const connection = connections[connectionIndex];
        if (connection.from === selectedId || connection.to === selectedId) connections.splice(connectionIndex, 1);
      }
      selectedId = null;
      renderNodes();
      refreshInspector();
    });
  }

  function refreshInspector() {
    renderInspector().catch((error) => {
      $("previewStatus").textContent = error.message || "Could not load block settings.";
    });
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" })[character]);
  }

  async function importMedia(files) {
    if (!session) {
      $("previewStatus").textContent = "Sign in on Grational before importing";
      return;
    }
    let imported = 0;
    const skipped = [];
    for (const file of files) {
      if (!file.type.startsWith("video/") && !file.type.startsWith("audio/")) {
        skipped.push(`${file.name}: unsupported file type`);
        continue;
      }
      if (file.size > 100 * 1024 * 1024) {
        skipped.push(`${file.name}: over the 100 MB import limit`);
        continue;
      }
      const id = await GrationalDB.addVideo({
        owner_id: session.id,
        ownerId: session.id,
        title: file.name,
        uploader_name: session.username,
        storage_path: `${session.id}/${crypto.randomUUID()}-${file.name}`,
        blob: file,
        mime_type: file.type
      });
      addNode(file.type.startsWith("audio/") ? "audio" : "video", file.name.replace(/\.[^.]+$/, ""));
      const added = nodes[nodes.length - 1];
      added.config.targetMediaId = String(id);
      imported++;
    }
    renderNodes();
    refreshInspector();
    const importedMessage = imported
      ? `Imported ${imported} media file${imported === 1 ? "" : "s"} to your ${window.GrationalCloudMode ? "Grational" : "local"} library.`
      : "";
    const skippedMessage = skipped.length ? ` Skipped: ${skipped.join("; ")}.` : "";
    $("previewStatus").textContent = importedMessage + skippedMessage || "No supported media files were selected.";
  }

  function ensureAudioMixer() {
    if (audioMixer) return audioMixer;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    const context = new AudioContextClass();
    const destination = context.createMediaStreamDestination();
    const videoSource = context.createMediaElementSource($("previewVideo"));
    const audioSource = context.createMediaElementSource($("previewAudio"));
    const videoGain = context.createGain();
    const audioGain = context.createGain();
    videoSource.connect(videoGain);
    audioSource.connect(audioGain);
    for (const gain of [videoGain, audioGain]) {
      gain.connect(context.destination);
      gain.connect(destination);
    }
    audioMixer = { context, destination, videoGain, audioGain };
    return audioMixer;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, Number(value) || 0));
  }

  function drawPreviewFrame() {
    if (!isRendering) return;
    const video = $("previewVideo");
    const canvas = $("renderCanvas");
    const context = canvas.getContext("2d");
    const state = renderState || {};
    context.fillStyle = "#080d17";
    context.fillRect(0, 0, canvas.width, canvas.height);

    if (video.readyState >= 2 && video.videoWidth > 0) {
      const cropX = clamp(state.cropX, 0, 90);
      const cropY = clamp(state.cropY, 0, 90);
      const cropWidth = clamp(state.cropWidth ?? 100, 10, 100 - cropX);
      const cropHeight = clamp(state.cropHeight ?? 100, 10, 100 - cropY);
      const sourceX = video.videoWidth * cropX / 100;
      const sourceY = video.videoHeight * cropY / 100;
      const sourceWidth = video.videoWidth * cropWidth / 100;
      const sourceHeight = video.videoHeight * cropHeight / 100;
      const elapsed = Math.max(0, video.currentTime - (state.clipStart || 0));
      const remaining = Math.max(0, (state.clipEnd || video.duration) - video.currentTime);
      const transitionFade = state.transition === "fade" ? Number(state.transitionDuration) || 0 : 0;
      const fadeSeconds = Math.max(Number(state.fadeDuration) || 0, transitionFade);
      let alpha = 1;
      if (fadeSeconds) {
        alpha = Math.min(1, elapsed / fadeSeconds, remaining / fadeSeconds);
      }

      context.save();
      if (state.transition === "wipe" && Number(state.transitionDuration) > 0) {
        const progress = clamp(elapsed / state.transitionDuration, 0, 1);
        context.beginPath();
        context.rect(0, 0, canvas.width * progress, canvas.height);
        context.clip();
      }
      context.filter = state.filter && state.filter !== "none" ? state.filter : "none";
      context.globalAlpha = alpha;
      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate((Number(state.rotation) || 0) * Math.PI / 180);
      context.drawImage(
        video, sourceX, sourceY, sourceWidth, sourceHeight,
        -canvas.width / 2, -canvas.height / 2, canvas.width, canvas.height
      );
      context.restore();

      for (const overlay of state.overlays || []) {
        const config = overlay.config || {};
        const fontSize = clamp(config.fontSize, 8, 180) || 48;
        const x = canvas.width * clamp(config.x ?? 50, 0, 100) / 100;
        const y = canvas.height * clamp(config.y ?? 85, 0, 100) / 100;
        context.save();
        context.font = `700 ${fontSize}px system-ui, sans-serif`;
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.lineWidth = Math.max(2, fontSize / 12);
        context.strokeStyle = "rgba(0,0,0,.7)";
        context.fillStyle = config.color || "#ffffff";
        context.strokeText(config.text || config.value || overlay.title, x, y);
        context.fillText(config.text || config.value || overlay.title, x, y);
        context.restore();
      }
    }
    renderFrameId = requestAnimationFrame(drawPreviewFrame);
  }

  function startPreviewRenderer(state) {
    renderState = state;
    isRendering = true;
    $("renderCanvas").style.display = "block";
    cancelAnimationFrame(renderFrameId);
    renderFrameId = requestAnimationFrame(drawPreviewFrame);
  }

  function stopPreviewRenderer() {
    isRendering = false;
    cancelAnimationFrame(renderFrameId);
  }

  function assetUrl(asset) {
    if (!mediaUrls.has(asset.id)) mediaUrls.set(asset.id, URL.createObjectURL(asset.blob));
    return mediaUrls.get(asset.id);
  }

  async function waitForMetadata(element) {
    if (element.readyState >= 1) return;
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Timed out reading the media file.")), 10000);
      element.addEventListener("loadedmetadata", () => { clearTimeout(timeout); resolve(); }, { once: true });
      element.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("This media file could not be decoded.")); }, { once: true });
    });
  }

  async function playAsset(asset, state, status, segment = null) {
    if (!asset?.blob) throw new Error("Choose a media source for each media block.");
    const isAudio = (asset.mime_type || asset.blob.type || "").startsWith("audio/");
    const element = $(isAudio ? "previewAudio" : "previewVideo");
    const mixer = ensureAudioMixer();
    if (mixer) {
      await mixer.context.resume();
      mixer.videoGain.gain.value = state.muted ? 0 : clamp(state.volume ?? 1, 0, 1);
      mixer.audioGain.gain.value = state.muted ? 0 : clamp(state.volume ?? 1, 0, 1);
    }
    const url = assetUrl(asset);
    if (element.src !== url) {
      element.src = url;
      element.load();
    }
    await waitForMetadata(element);
    const playbackRate = clamp(state.speed ?? 1, 0.25, 4);
    element.playbackRate = playbackRate;
    const start = Math.max(0, segment?.start ?? state.trimStart ?? 0);
    const rawEnd = segment?.end ?? (state.trimEnd === "" ? element.duration : Number(state.trimEnd));
    const end = Math.min(element.duration || rawEnd, Math.max(start + 0.05, Number(rawEnd) || element.duration));
    if (start >= element.duration || end <= start) {
      status.textContent = `No media to play in ${asset.title || "this clip"}`;
      return;
    }
    element.currentTime = start;
    state.clipStart = start;
    state.clipEnd = end;
    status.textContent = `Playing ${asset.title || "video clip"}`;
    if (!isAudio) startPreviewRenderer(state);
    if (mixer) {
      const gain = isAudio ? mixer.audioGain.gain : mixer.videoGain.gain;
      const level = state.muted ? 0 : clamp(state.volume ?? 1, 0, 1);
      const now = mixer.context.currentTime;
      const fade = Math.min(Math.max(0, Number(state.fadeDuration) || 0), (end - start) / 2);
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(fade ? 0 : level, now);
      if (fade) {
        gain.linearRampToValueAtTime(level, now + fade);
        gain.setValueAtTime(level, now + Math.max(fade, end - start - fade));
        gain.linearRampToValueAtTime(0, now + (end - start) / playbackRate);
      }
    }
    try {
      await element.play();
    } catch (error) {
      throw new Error(`Playback was blocked: ${error.message}`);
    }
    await new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        element.removeEventListener("ended", finish);
        element.removeEventListener("timeupdate", checkEnd);
        element.pause();
        resolve();
      };
      const checkEnd = () => {
        if (element.currentTime >= end) finish();
      };
      const timeout = setTimeout(finish, Math.max(500, ((end - start) / playbackRate + 2) * 1000));
      element.addEventListener("ended", finish, { once: true });
      element.addEventListener("timeupdate", checkEnd);
    });
  }

  function outgoing(node) {
    return connections.filter((connection) => connection.from === node.id);
  }

  function nextNode(node, port = "next") {
    const connection = connections.find((item) => item.from === node.id && item.port === port);
    return nodes.find((item) => item.id === connection?.to) || null;
  }

  function evaluateCondition(expression, variables) {
    const condition = String(expression || "").trim();
    const match = condition.match(/^([a-zA-Z_]\w*)\s*(==|!=|>=|<=|>|<)\s*(.+)$/);
    if (!match) {
      const value = variables[condition.toLowerCase()] ?? condition.toLowerCase();
      return value === true || value === 1 || ["true","yes","1"].includes(String(value).toLowerCase());
    }
    const [, name, operator, rawRight] = match;
    const left = variables[name] ?? 0;
    const rightText = rawRight.trim().replace(/^["']|["']$/g, "");
    const right = rightText in variables ? variables[rightText] : (Number.isNaN(Number(rightText)) ? rightText : Number(rightText));
    switch (operator) {
      case "==": return left == right;
      case "!=": return left != right;
      case ">": return Number(left) > Number(right);
      case "<": return Number(left) < Number(right);
      case ">=": return Number(left) >= Number(right);
      case "<=": return Number(left) <= Number(right);
      default: return false;
    }
  }

  function startRecording(title) {
    if (!session) throw new Error("Sign in before exporting a video.");
    if (!window.MediaRecorder || !$("renderCanvas").captureStream) {
      throw new Error("Video export is not supported by this browser.");
    }
    const mimeType = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]
      .find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) throw new Error("This browser cannot encode WebM video.");
    const canvasStream = $("renderCanvas").captureStream(30);
    try {
      const mixer = ensureAudioMixer();
      if (mixer) {
        for (const track of mixer.destination.stream.getAudioTracks()) canvasStream.addTrack(track);
      }
      const recorder = new MediaRecorder(canvasStream, { mimeType });
      const chunks = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      const stopped = new Promise((resolve, reject) => {
        recorder.onstop = resolve;
        recorder.onerror = () => reject(new Error("The video export failed."));
      });
      recorder.start(250);
      return { recorder, stream: canvasStream, chunks, stopped, title, mimeType };
    } catch (error) {
      canvasStream.getTracks().forEach((track) => track.stop());
      throw error;
    }
  }

  async function finishRecording(recording) {
    if (!recording) return;
    if (recording.recorder.state !== "inactive") recording.recorder.stop();
    try {
      await recording.stopped;
    } finally {
      recording.stream.getTracks().forEach((track) => track.stop());
    }
    const blob = new Blob(recording.chunks, { type: recording.mimeType });
    if (!blob.size) throw new Error("The exported video was empty.");
    await GrationalDB.addVideo({
      owner_id: session.id,
      ownerId: session.id,
      title: recording.title,
      uploader_name: session.username,
      storage_path: `${session.id}/export-${crypto.randomUUID()}.webm`,
      blob,
      mime_type: recording.mimeType
    });
    $("previewStatus").textContent = window.GrationalCloudMode
      ? "Video exported to your Grational library."
      : "Video exported to your local library. Public sharing is not available in local-only mode.";
  }

  async function discardRecording(recording) {
    if (!recording) return;
    if (recording.recorder.state !== "inactive") recording.recorder.stop();
    try {
      await recording.stopped;
    } finally {
      recording.stream.getTracks().forEach((track) => track.stop());
    }
  }

  async function runPreview() {
    const status = $("previewStatus");
    let allAssets;
    try {
      allAssets = await GrationalDB.listVideos();
    } catch (error) {
      status.textContent = error.message || `Could not load ${window.GrationalCloudMode ? "Grational" : "local"} videos.`;
      return;
    }
    const assets = allAssets.filter((asset) => asset.owner_id === session?.id);
    const variables = Object.create(null);
    const state = {
      speed: 1, volume: 1, muted: false, filter: "none", cropX: 0, cropY: 0,
      cropWidth: 100, cropHeight: 100, rotation: 0, fadeDuration: 0,
      transition: "", transitionDuration: 0, overlays: [], trimStart: 0, trimEnd: ""
    };
    let recording = null;
    let current = nodes.find((node) => !connections.some((connection) => connection.to === node.id)) || nodes[0];
    if (!current) {
      status.textContent = "Add a block to preview";
      return;
    }
    const reachable = new Set();
    const pending = [current];
    while (pending.length) {
      const node = pending.pop();
      if (reachable.has(node.id)) continue;
      reachable.add(node.id);
      for (const connection of outgoing(node)) {
        const target = nodes.find((item) => item.id === connection.to);
        if (target) pending.push(target);
      }
    }
    const exportNode = nodes.find((node) => node.type === "export" && reachable.has(node.id));
    let exportExecuted = false;

    try {
      renderState = state;
      startPreviewRenderer(state);
      if (exportNode) recording = startRecording(exportNode.config.value || $("projectName").value || "Grational edit");
      status.textContent = "Running project";
      const visits = new Map();
      let steps = 0;
      while (current && steps < 400) {
        steps++;
        const visitsForNode = (visits.get(current.id) || 0) + 1;
        visits.set(current.id, visitsForNode);
        if (visitsForNode > 25) throw new Error("A block loop ran more than 25 times; check the wire connections.");
        const config = current.config || {};
        const assetById = (id) => assets.find((asset) => String(asset.id) === String(id));

        if (["video","vca","playlist"].includes(current.type)) {
          await playAsset(assetById(config.targetMediaId), state, status);
          current = nextNode(current);
        } else if (current.type === "audio") {
          await playAsset(assetById(config.targetMediaId), state, status);
          current = nextNode(current);
        } else if (current.type === "trim") {
          state.trimStart = Math.max(0, Number(config.trimStart) || 0);
          state.trimEnd = config.trimEnd === "" ? "" : Math.max(state.trimStart + 0.05, Number(config.trimEnd) || 0);
          current = nextNode(current);
        } else if (current.type === "split") {
          const asset = assetById(config.targetMediaId);
          await playAsset(asset, { ...state, trimStart: 0, trimEnd: "" }, status, { start: 0, end: Number(config.splitAt) || 2 });
          await playAsset(asset, { ...state, trimStart: 0, trimEnd: "" }, status, { start: Number(config.splitAt) || 2, end: asset?.blob ? Number.MAX_SAFE_INTEGER : 2 });
          current = nextNode(current);
        } else if (current.type === "merge") {
          await playAsset(assetById(config.sourceA), state, status);
          await playAsset(assetById(config.sourceB), state, status);
          current = nextNode(current);
        } else if (["text","subtitle","caption"].includes(current.type)) {
          state.overlays.push(current);
          current = nextNode(current);
        } else if (current.type === "speed") {
          state.speed = clamp(config.speed, 0.25, 4);
          current = nextNode(current);
        } else if (current.type === "volume") {
          state.volume = clamp(config.volume, 0, 1);
          current = nextNode(current);
        } else if (current.type === "mute") {
          state.muted = true;
          current = nextNode(current);
        } else if (current.type === "filter" || current.type === "color") {
          state.filter = config.filter || "none";
          current = nextNode(current);
        } else if (current.type === "crop") {
          Object.assign(state, { cropX: config.cropX, cropY: config.cropY, cropWidth: config.cropWidth, cropHeight: config.cropHeight });
          current = nextNode(current);
        } else if (current.type === "rotate") {
          state.rotation = Number(config.rotation) || 0;
          current = nextNode(current);
        } else if (current.type === "fade") {
          state.fadeDuration = clamp(config.fadeDuration, 0, 10);
          current = nextNode(current);
        } else if (current.type === "transition") {
          state.transition = config.transition || "fade";
          state.transitionDuration = clamp(config.duration, 0.1, 5);
          current = nextNode(current);
        } else if (current.type === "marker") {
          status.textContent = `Marker: ${config.value || current.title}`;
          current = nextNode(current);
        } else if (current.type === "set") {
          variables[config.variableName || "value"] = config.variableValue;
          current = nextNode(current);
        } else if (current.type === "variable") {
          status.textContent = `${config.variableName || "value"} = ${variables[config.variableName || "value"] ?? "undefined"}`;
          current = nextNode(current);
        } else if (current.type === "counter") {
          const name = config.variableName || "counter";
          variables[name] = (Number(variables[name]) || 0) + (Number(config.variableValue) || 1);
          current = nextNode(current);
        } else if (current.type === "if") {
          current = nextNode(current, evaluateCondition(config.condition, variables) ? "true" : "false");
        } else if (current.type === "switch") {
          const value = String(variables[config.variableName] ?? "");
          const port = value === String(config.caseOne) ? "case1" : value === String(config.caseTwo) ? "case2" : "default";
          current = nextNode(current, port);
        } else if (current.type === "random") {
          const choices = outgoing(current);
          current = choices.length ? nodes.find((node) => node.id === choices[Math.floor(Math.random() * choices.length)].to) : null;
        } else if (current.type === "loop") {
          const body = nextNode(current);
          const count = clamp(config.repeats || 2, 1, 20);
          if (body && ["video","vca","playlist","audio"].includes(body.type)) {
            for (let index = 0; index < count; index++) await playAsset(assetById(body.config.targetMediaId), state, status);
            current = nextNode(body);
          } else current = body;
        } else if (current.type === "wait") {
          const seconds = clamp(config.duration, 0, 30);
          status.textContent = `Waiting ${seconds}s`;
          await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
          current = nextNode(current);
        } else if (current.type === "scene") {
          status.textContent = `Scene: ${config.sceneName || current.title}`;
          current = nextNode(current);
        } else if (current.type === "export") {
          exportExecuted = true;
          current = null;
        } else {
          current = nextNode(current);
        }
      }
      if (current) throw new Error("Preview stopped at the 400-step safety limit.");
      if (recording && exportExecuted) await finishRecording(recording);
      else if (recording) {
        await discardRecording(recording);
        status.textContent = "Preview complete; the Export block was not reached.";
      }
      else status.textContent = "Preview complete";
    } catch (error) {
      if (recording) await discardRecording(recording).catch(() => {});
      status.textContent = error.message || "Preview failed.";
    } finally {
      stopPreviewRenderer();
      if (!exportNode) $("renderCanvas").style.display = "none";
    }
  }

  async function saveProject() {
    if (!session) {
      $("previewStatus").textContent = "Sign in on Grational before saving";
      return;
    }
    const project = await GrationalDB.saveProject({
      ...(projectId ? { id: projectId } : {}),
      kind: "video",
      name: $("projectName").value,
      ownerId: session.id,
      nodes: structuredClone(nodes),
      connections: structuredClone(connections),
      updatedAt: Date.now()
    });
    projectId = project.id;
    $("previewStatus").textContent = window.GrationalCloudMode ? "Project saved to your Grational account." : "Project saved locally";
  }

  function createDrawerItem(label, detail, actionLabel, onAction) {
    const row = document.createElement("div");
    row.className = "drawer-item";
    const text = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = label;
    const description = document.createElement("small");
    description.textContent = detail;
    text.append(title, document.createElement("br"), description);
    row.appendChild(text);
    if (actionLabel && onAction) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn";
      button.textContent = actionLabel;
      button.addEventListener("click", onAction);
      row.appendChild(button);
    }
    return row;
  }

  async function showMenu(action) {
    const content = $("drawerContent");
    content.replaceChildren();
    if (!session) {
      const signIn = document.createElement("p");
      signIn.textContent = "Sign in to save projects and use your video library. ";
      const link = document.createElement("a");
      link.href = "./index.html#account";
      link.textContent = "Open account";
      signIn.appendChild(link);
      content.appendChild(signIn);
      return;
    }

    if (action === "saved" || action === "add-video") {
      const heading = document.createElement("h3");
      heading.textContent = action === "saved" ? "Saved media" : "Add a media clip";
      content.appendChild(heading);
      const videos = (await GrationalDB.listVideos()).filter((video) => video.owner_id === session.id);
      if (action === "add-video") {
        const importButton = document.createElement("button");
        importButton.type = "button";
        importButton.className = "btn primary";
        importButton.textContent = "Import video or audio files";
        importButton.addEventListener("click", () => $("mediaInput").click());
        content.appendChild(importButton);
      }
      if (!videos.length) {
        const empty = document.createElement("p");
        empty.textContent = "No saved media yet.";
        content.appendChild(empty);
      }
      videos.forEach((video) => {
        content.appendChild(createDrawerItem(video.title, video.mime_type || (window.GrationalCloudMode ? "Saved online" : "Saved locally"), action === "add-video" ? "Add clip" : "Use clip", () => {
          const type = (video.mime_type || video.blob?.type || "").startsWith("audio/") ? "audio" : "video";
          addNode(type, video.title);
          nodes[nodes.length - 1].config.targetMediaId = String(video.id);
          refreshInspector();
          closeDrawers();
        }));
      });
      return;
    }

    if (action === "projects") {
      const heading = document.createElement("h3");
      heading.textContent = "Saved projects";
      content.appendChild(heading);
      const projects = await GrationalDB.listProjects(session.id);
      projects.filter((project) => project.kind !== "animation").forEach((project) => {
        content.appendChild(createDrawerItem(project.name, "Video editor project", "Open", () => {
          projectId = project.id;
          $("projectName").value = project.name;
          nodes.splice(0, nodes.length, ...(project.nodes || []));
          connections.splice(0, connections.length, ...(project.connections || []));
          selectedId = null;
          renderNodes();
          refreshInspector();
          $("previewStatus").textContent = "Project loaded";
          closeDrawers();
        }));
      });
      if (!projects.some((project) => project.kind !== "animation")) {
        const empty = document.createElement("p");
        empty.textContent = "No saved video-editor projects yet.";
        content.appendChild(empty);
      }
      return;
    }

    if (action === "publish") {
      await saveProject();
      const warning = document.createElement("p");
      warning.textContent = window.GrationalCloudMode
        ? "Editor project saved to your Grational account. Projects remain private; export a video to add a playable video to your public library."
        : "Project saved in this browser. Public publishing is not available in local-only mode; connecting a shared hosting backend is required before viewers can access it.";
      content.appendChild(warning);
      const guidelines = document.createElement("a");
      guidelines.href = "./rule.html";
      guidelines.textContent = "Review Grational Terms and Community Guidelines";
      content.appendChild(guidelines);
      return;
    }

    if (action === "settings") {
      const label = document.createElement("label");
      label.className = "field";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = snapToGrid;
      checkbox.addEventListener("change", () => { snapToGrid = checkbox.checked; });
      label.append(checkbox, document.createTextNode(" Snap blocks to the canvas grid"));
      content.appendChild(label);
      const info = document.createElement("p");
      info.textContent = window.GrationalCloudMode
        ? "Projects are stored in your Grational account; uploaded videos are shared online."
        : "Projects and imported videos are stored in this browser only.";
      content.appendChild(info);
    }
  }

  function closeDrawers() {
    $("rightDrawer").classList.remove("open");
    $("palette").classList.remove("open");
    $("rightDrawer").setAttribute("aria-hidden", "true");
    $("palette").setAttribute("aria-hidden", "true");
    $("rightMenuToggle").setAttribute("aria-expanded", "false");
    $("leftMenuToggle").setAttribute("aria-expanded", "false");
    $("drawerBackdrop").hidden = true;
  }

  function openDrawer(side) {
    closeDrawers();
    if (side === "right") {
      $("rightDrawer").classList.add("open");
      $("rightDrawer").setAttribute("aria-hidden", "false");
      $("rightMenuToggle").setAttribute("aria-expanded", "true");
    } else {
      $("palette").classList.add("open");
      $("palette").setAttribute("aria-hidden", "false");
      $("leftMenuToggle").setAttribute("aria-expanded", "true");
    }
    $("drawerBackdrop").hidden = false;
  }

  createPalette("standardBlocks", standard, false);
  createPalette("specialBlocks", special, true);
  $("nodeCanvas").addEventListener("click", () => {
    selectedId = null;
    renderNodes();
    refreshInspector();
  });
  $("importMedia").addEventListener("click", () => $("mediaInput").click());
  $("mediaInput").addEventListener("change", (event) => {
    const input = event.currentTarget;
    importMedia([...input.files]).catch((error) => {
      $("previewStatus").textContent = error.message || "Could not import these files.";
    }).finally(() => { input.value = ""; });
  });
  $("runProject").addEventListener("click", runPreview);
  $("saveProject").addEventListener("click", saveProject);
  $("leftMenuToggle").addEventListener("click", () => openDrawer("left"));
  $("rightMenuToggle").addEventListener("click", () => openDrawer("right"));
  $("drawerBackdrop").addEventListener("click", closeDrawers);
  $("rightDrawer").querySelectorAll("[data-action]").forEach((button) => {
    button.addEventListener("click", () => showMenu(button.dataset.action).catch((error) => {
      $("drawerContent").textContent = error.message || "Could not open this menu.";
    }));
  });
  let touchStart = null;
  document.addEventListener("touchstart", (event) => {
    const touch = event.changedTouches[0];
    touchStart = { x: touch.clientX, y: touch.clientY };
  }, { passive: true });
  document.addEventListener("touchend", (event) => {
    if (!touchStart) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - touchStart.x;
    const dy = touch.clientY - touchStart.y;
    if (Math.abs(dy) < 70 && Math.abs(dx) > 90) {
      if (touchStart.x < 24 && dx > 0) openDrawer("left");
      else if (touchStart.x > window.innerWidth - 24 && dx < 0) openDrawer("right");
    }
    touchStart = null;
  }, { passive: true });

  async function init() {
    if (window.GrationalAdmissionReady && !(await window.GrationalAdmissionReady)) return;
    session = await GrationalDB.getSession();
    if (!session) {
      $("previewStatus").textContent = window.GrationalCloudMode
        ? "Sign in to use your Grational media library."
        : "Local preview mode · sign in to save and import";
    } else {
      $("previewStatus").textContent = `Ready as ${session.username || session.email}.`;
    }
    renderNodes();
    refreshInspector();
  }
  init();
})();
