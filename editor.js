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
      config: { value: "", speed: 1, duration: 2, targetMediaId: "", repeats: 2, condition: "" }
    };
    nextPosition += 170;
    if (nextPosition > 780) nextPosition = 24;
    nodes.push(node);
    selectedId = node.id;
    renderNodes();
    renderInspector();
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
      const startY = from.y + (connection.port === "true" ? 22 : connection.port === "false" ? 50 : 35);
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
      const outputPorts = node.type === "if" ? [["true", "true"], ["false", "false"]] : [["next", "out"]];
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
        renderInspector();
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

    let mediaOptions = '<option value="">Choose local video</option>';
    const videos = await GrationalDB.listVideos();
    if (selectedId !== selectedNodeId) return;
    for (const video of videos) {
      if (video.owner_id === session?.id) {
        mediaOptions += `<option value="${video.id}" ${node.config.targetMediaId === String(video.id) ? "selected" : ""}>${escapeHtml(video.title)}</option>`;
      }
    }

    inspector.innerHTML = `
      <label>Name<input id="nodeName" value="${escapeHtml(node.title)}"></label>
      ${["video","audio","vca","playlist"].includes(node.type) ? `<label>Source<select id="nodeTarget">${mediaOptions}</select></label>` : ""}
      ${node.type === "speed" ? '<label>Playback speed<select id="nodeSpeed"><option value="0.5">0.5×</option><option value="1">1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label>' : ""}
      ${["loop","wait","random","counter","switch","set","scene"].includes(node.type) ? '<label>Value<input id="nodeValue" value=""></label>' : ""}
      ${node.type === "loop" ? '<label>Repeats<input id="nodeRepeats" type="number" min="1" max="20" value="2"></label>' : ""}
      ${node.type === "if" ? '<label>Condition<input id="nodeCondition" placeholder="Example: views > 100"></label>' : ""}
      ${["text","subtitle","caption"].includes(node.type) ? '<label>Text<textarea id="nodeText"></textarea></label>' : ""}
      <button id="deleteNode" class="btn" type="button">Delete block</button>
    `;

    $("nodeName").addEventListener("input", (event) => {
      node.title = event.target.value;
      renderNodes();
    });
    $("nodeTarget")?.addEventListener("change", (event) => { node.config.targetMediaId = event.target.value; });
    $("nodeSpeed")?.addEventListener("change", (event) => { node.config.speed = Number(event.target.value); });
    $("nodeValue")?.addEventListener("input", (event) => { node.config.value = event.target.value; renderNodes(); });
    $("nodeRepeats")?.addEventListener("input", (event) => { node.config.repeats = Math.max(1, Number(event.target.value)); renderNodes(); });
    $("nodeCondition")?.addEventListener("input", (event) => { node.config.condition = event.target.value; });
    $("nodeText")?.addEventListener("input", (event) => { node.config.value = event.target.value; });
    $("deleteNode").addEventListener("click", () => {
      const index = nodes.findIndex((item) => item.id === selectedId);
      if (index >= 0) nodes.splice(index, 1);
      for (let connectionIndex = connections.length - 1; connectionIndex >= 0; connectionIndex--) {
        const connection = connections[connectionIndex];
        if (connection.from === selectedId || connection.to === selectedId) connections.splice(connectionIndex, 1);
      }
      selectedId = null;
      renderNodes();
      renderInspector();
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
    for (const file of files) {
      if (!file.type.startsWith("video/")) continue;
      const id = await GrationalDB.addVideo({
        owner_id: session.id,
        ownerId: session.id,
        title: file.name,
        uploader_name: session.username,
        storage_path: `${session.id}/${crypto.randomUUID()}-${file.name}`,
        blob: file
      });
      addNode("video", file.name.replace(/\.[^.]+$/, ""));
      const added = nodes[nodes.length - 1];
      added.config.targetMediaId = String(id);
    }
    renderNodes();
    renderInspector();
  }

  async function runPreview() {
    const video = $("previewVideo");
    const status = $("previewStatus");
    const videos = await GrationalDB.listVideos();
    const playMedia = async (node) => {
      const sourceId = node.config.targetMediaId;
      const source = videos.find((item) => String(item.id) === String(sourceId));
      if (!source?.blob) return;
      video.src = URL.createObjectURL(source.blob);
      video.playbackRate = node.config.speed || 1;
      await video.play();
      status.textContent = `Playing ${node.title}`;
      await new Promise((resolve) => {
        video.addEventListener("ended", resolve, { once: true });
      });
    };

    const next = (node, port = "next") => {
      const connection = connections.find((item) => item.from === node.id && item.port === port);
      return nodes.find((item) => item.id === connection?.to) || null;
    };
    let current = nodes.find((node) => !connections.some((connection) => connection.to === node.id)) || nodes[0];
    if (!current) {
      status.textContent = "Add a block to preview";
      return;
    }

    status.textContent = "Running project";
    let steps = 0;
    while (current && steps < 200) {
      steps++;
      if (["video","vca","playlist"].includes(current.type)) {
        await playMedia(current);
        current = next(current);
      } else if (current.type === "wait") {
        const seconds = Math.max(0, Math.min(30, Number(current.config.duration) || 2));
        status.textContent = `Waiting ${seconds}s`;
        await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
        current = next(current);
      } else if (current.type === "if") {
        const condition = String(current.config.condition || "").trim().toLowerCase();
        current = next(current, ["true","1","yes"].includes(condition) ? "true" : "false");
      } else if (current.type === "loop") {
        const body = next(current);
        const count = Math.max(1, Math.min(20, Number(current.config.repeats) || 2));
        if (body && ["video","vca","playlist"].includes(body.type)) {
          for (let index = 0; index < count; index++) await playMedia(body);
          current = next(body);
        } else {
          current = body;
        }
      } else {
        current = next(current);
      }
    }
    status.textContent = current ? "Preview stopped at the 200-step safety limit" : "Preview complete";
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
    $("previewStatus").textContent = "Project saved locally";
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
      signIn.textContent = "Sign in to save projects and use your local video library. ";
      const link = document.createElement("a");
      link.href = "./index.html#account";
      link.textContent = "Open account";
      signIn.appendChild(link);
      content.appendChild(signIn);
      return;
    }

    if (action === "saved" || action === "add-video") {
      const heading = document.createElement("h3");
      heading.textContent = action === "saved" ? "Saved videos" : "Add a video clip";
      content.appendChild(heading);
      const videos = (await GrationalDB.listVideos()).filter((video) => video.owner_id === session.id);
      if (action === "add-video") {
        const importButton = document.createElement("button");
        importButton.type = "button";
        importButton.className = "btn primary";
        importButton.textContent = "Import video files";
        importButton.addEventListener("click", () => $("mediaInput").click());
        content.appendChild(importButton);
      }
      if (!videos.length) {
        const empty = document.createElement("p");
        empty.textContent = "No saved videos yet.";
        content.appendChild(empty);
      }
      videos.forEach((video) => {
        content.appendChild(createDrawerItem(video.title, video.mime_type || "Saved locally", action === "add-video" ? "Add clip" : "Use clip", () => {
          addNode("video", video.title);
          nodes[nodes.length - 1].config.targetMediaId = String(video.id);
          renderInspector();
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
          renderInspector();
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
      warning.textContent = "Project saved in this browser. Public publishing is not available in local-only mode; connecting a shared hosting backend is required before viewers can access it.";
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
      info.textContent = "Projects and imported videos are stored in this browser only.";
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
    renderInspector();
  });
  $("importMedia").addEventListener("click", () => $("mediaInput").click());
  $("mediaInput").addEventListener("change", (event) => importMedia([...event.target.files]));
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
    session = await GrationalDB.getSession();
    if (!session) {
      $("previewStatus").textContent = "Local preview mode · sign in to save and import";
    }
    renderNodes();
    renderInspector();
  }
  init();
})();
