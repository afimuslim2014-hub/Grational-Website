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
  let selectedId = null;
  let nextPosition = 24;
  let session = null;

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
  }

  function renderNodes() {
    const canvas = $("nodeCanvas");
    canvas.replaceChildren();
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
      drag = { x: event.clientX, y: event.clientY, nodeX: node.x, nodeY: node.y };
      element.setPointerCapture(event.pointerId);
    });
    element.addEventListener("pointermove", (event) => {
      if (!drag) return;
      node.x = Math.max(0, drag.nodeX + event.clientX - drag.x);
      node.y = Math.max(0, drag.nodeY + event.clientY - drag.y);
      element.style.left = node.x + "px";
      element.style.top = node.y + "px";
    });
    element.addEventListener("pointerup", () => { drag = null; });
  }

  async function renderInspector() {
    const inspector = $("inspector");
    const node = nodes.find((item) => item.id === selectedId);
    if (!node) {
      inspector.innerHTML = '<p class="empty-inspector">Select a block to edit its settings. Drag blocks around the canvas to organize your sequence.</p>';
      return;
    }

    let mediaOptions = '<option value="">Choose local video</option>';
    const videos = await GrationalDB.listVideos();
    for (const video of videos) {
      if (video.owner_id === session?.id) {
        mediaOptions += `<option value="${video.id}" ${node.config.targetMediaId === String(video.id) ? "selected" : ""}>${video.title}</option>`;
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
  }

  async function runPreview() {
    const video = $("previewVideo");
    const status = $("previewStatus");
    const mediaNodes = nodes.filter((node) => ["video","vca","playlist"].includes(node.type));
    if (!mediaNodes.length) {
      status.textContent = "Add a video block to preview";
      return;
    }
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
        video.onended = resolve;
        setTimeout(resolve, Math.max(800, (source.blob.size ? 5000 : 1000)));
      });
    };

    status.textContent = "Running project";
    for (const node of nodes) {
      if (node.type === "wait") {
        status.textContent = `Waiting ${node.config.duration || 2}s`;
        await new Promise((resolve) => setTimeout(resolve, (node.config.duration || 2) * 1000));
      } else if (node.type === "loop") {
        const target = nodes.find((item) => item.type === "video");
        for (let index = 0; index < (node.config.repeats || 2); index++) {
          if (target) await playMedia(target);
        }
      } else if (["video","vca","playlist"].includes(node.type)) {
        await playMedia(node);
      }
    }
    status.textContent = "Preview complete";
  }

  async function saveProject() {
    if (!session) {
      $("previewStatus").textContent = "Sign in on Grational before saving";
      return;
    }
    await GrationalDB.saveProject({
      name: $("projectName").value,
      ownerId: session.id,
      nodes,
      updatedAt: Date.now()
    });
    $("previewStatus").textContent = "Project saved locally";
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
