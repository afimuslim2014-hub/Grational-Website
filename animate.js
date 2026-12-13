(() => {
  const $ = (id) => document.getElementById(id);
  const canvas = $("stage");
  const context = canvas.getContext("2d");
  const layers = [];
  let selectedId = null;
  let duration = 5;
  let session = null;
  let projectId = null;
  let animationFrame = 0;
  let recording = false;

  function makeLayer(type) {
    const layer = {
      id: crypto.randomUUID(),
      type,
      name: type === "text" ? "Text layer" : type === "rectangle" ? "Rectangle" : "Circle",
      text: "Hello, Grational!",
      color: type === "text" ? "#173d89" : "#4f7df1",
      fromX: 120,
      fromY: 300,
      toX: 850,
      toY: 300,
      start: 0,
      end: duration,
      size: type === "text" ? 64 : 120
    };
    layers.push(layer);
    selectedId = layer.id;
    renderLayers();
    renderProperties();
    draw(Number($("playhead").value));
  }

  function renderLayers() {
    const list = $("layers");
    list.replaceChildren();
    layers.forEach((layer) => {
      const button = document.createElement("button");
      button.textContent = layer.name;
      button.classList.toggle("active", layer.id === selectedId);
      button.addEventListener("click", () => {
        selectedId = layer.id;
        renderLayers();
        renderProperties();
      });
      list.appendChild(button);
    });
  }

  function renderProperties() {
    const layer = layers.find((item) => item.id === selectedId);
    const properties = $("properties");
    if (!layer) {
      properties.textContent = "Add or select a layer to edit its animation.";
      return;
    }

    properties.innerHTML = `
      <label class="field">Layer name<input data-key="name" value="${escapeHtml(layer.name)}"></label>
      ${layer.type === "text" ? `<label class="field">Text<input data-key="text" value="${escapeHtml(layer.text)}"></label>` : ""}
      <label class="field">Color<input data-key="color" type="color" value="${escapeHtml(layer.color)}"></label>
      <label class="field">Start position <span class="xy"><input data-key="fromX" type="number" aria-label="Start X" value="${layer.fromX}"><input data-key="fromY" type="number" aria-label="Start Y" value="${layer.fromY}"></span></label>
      <label class="field">End position <span class="xy"><input data-key="toX" type="number" aria-label="End X" value="${layer.toX}"><input data-key="toY" type="number" aria-label="End Y" value="${layer.toY}"></span></label>
      <div class="xy">
        <label class="field">Starts at (s)<input data-key="start" type="number" min="0" step="0.1" value="${layer.start}"></label>
        <label class="field">Ends at (s)<input data-key="end" type="number" min="0.1" step="0.1" value="${layer.end}"></label>
      </div>
      <label class="field">${layer.type === "text" ? "Font size" : "Size"}<input data-key="size" type="number" min="8" max="500" value="${layer.size}"></label>
      <button id="deleteLayer">Delete layer</button>
    `;
    properties.querySelectorAll("[data-key]").forEach((input) => {
      input.addEventListener("input", () => {
        const key = input.dataset.key;
        layer[key] = ["fromX","fromY","toX","toY","start","end","size"].includes(key) ? Number(input.value) : input.value;
        if (key === "name") renderLayers();
        draw(Number($("playhead").value));
      });
    });
    $("deleteLayer").addEventListener("click", () => {
      const index = layers.findIndex((item) => item.id === selectedId);
      if (index >= 0) layers.splice(index, 1);
      selectedId = layers.at(-1)?.id || null;
      renderLayers();
      renderProperties();
      draw(Number($("playhead").value));
    });
  }

  function draw(time) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    for (const layer of layers) {
      const activeDuration = Math.max(0.01, layer.end - layer.start);
      const progress = Math.max(0, Math.min(1, (time - layer.start) / activeDuration));
      const x = layer.fromX + (layer.toX - layer.fromX) * progress;
      const y = layer.fromY + (layer.toY - layer.fromY) * progress;
      context.fillStyle = layer.color;
      if (layer.type === "text") {
        context.font = `700 ${layer.size}px system-ui, sans-serif`;
        context.textBaseline = "middle";
        context.fillText(layer.text, x, y);
      } else if (layer.type === "rectangle") {
        context.fillRect(x, y, layer.size, layer.size * 0.65);
      } else {
        context.beginPath();
        context.arc(x, y, layer.size / 2, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  function setTime(time) {
    const clamped = Math.max(0, Math.min(duration, time));
    $("playhead").value = String(clamped);
    $("timeReadout").textContent = `${clamped.toFixed(1)} / ${duration.toFixed(1)}s`;
    draw(clamped);
  }

  function play() {
    cancelAnimationFrame(animationFrame);
    const started = performance.now() - Number($("playhead").value) * 1000;
    const tick = (now) => {
      const time = (now - started) / 1000;
      if (time >= duration) {
        setTime(duration);
        return;
      }
      setTime(time);
      animationFrame = requestAnimationFrame(tick);
    };
    animationFrame = requestAnimationFrame(tick);
  }

  function stop() {
    cancelAnimationFrame(animationFrame);
    setTime(0);
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;" })[character]);
  }

  async function saveProject() {
    if (!session) throw new Error("Sign in on Grational before saving.");
    const project = await GrationalDB.saveProject({
      ...(projectId ? { id: projectId } : {}),
      kind: "animation",
      name: $("projectTitle").value.trim() || "Untitled animation",
      ownerId: session.id,
      duration,
      layers: structuredClone(layers),
      updatedAt: Date.now()
    });
    projectId = project.id;
    await loadProjectChoices();
    $("savedProjects").value = String(projectId);
    $("notice").textContent = window.GrationalCloudMode
      ? "Animation project saved to your Grational account."
      : "Animation project saved locally.";
  }

  async function exportVideo() {
    if (!session) throw new Error("Sign in on Grational before exporting.");
    if (!window.MediaRecorder || !canvas.captureStream) throw new Error("WebM recording is not supported by this browser.");
    if (recording) return;
    recording = true;
    $("exportAnimation").disabled = true;
    const mimeType = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) throw new Error("This browser cannot export WebM video.");
    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType });
    const chunks = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    const stopped = new Promise((resolve, reject) => {
      recorder.onstop = resolve;
      recorder.onerror = () => reject(new Error("Could not export the animation."));
    });
    recorder.start();
    const started = performance.now();
    const renderFrame = (now) => {
      const elapsed = (now - started) / 1000;
      setTime(Math.min(duration, elapsed));
      $("notice").textContent = `Exporting animation… ${Math.min(100, Math.round(elapsed / duration * 100))}%`;
      if (elapsed < duration) {
        animationFrame = requestAnimationFrame(renderFrame);
      } else {
        recorder.stop();
      }
    };
    animationFrame = requestAnimationFrame(renderFrame);
    try {
      await stopped;
    } finally {
      stream.getTracks().forEach((track) => track.stop());
    }
    const blob = new Blob(chunks, { type: mimeType });
    if (!blob.size) throw new Error("The exported video was empty.");
    const id = await GrationalDB.addVideo({
      owner_id: session.id,
      ownerId: session.id,
      title: $("projectTitle").value.trim() || "Animation",
      uploader_name: session.username,
      storage_path: `${session.id}/animation-${crypto.randomUUID()}.webm`,
      blob,
      mime_type: mimeType
    });
    $("notice").textContent = window.GrationalCloudMode
      ? `Exported video #${id} to your Grational library.`
      : `Exported video #${id}. Open the video editor and select it as a Video clip source.`;
  }

  async function loadProjectChoices() {
    const select = $("savedProjects");
    const projects = session ? await GrationalDB.listProjects(session.id) : [];
    select.replaceChildren(new Option("Open saved animation…", ""));
    projects.filter((project) => project.kind === "animation").forEach((project) => {
      select.add(new Option(project.name, String(project.id)));
    });
  }

  async function openProject(id) {
    const project = (await GrationalDB.listProjects(session.id)).find((item) => String(item.id) === id && item.kind === "animation");
    if (!project) return;
    projectId = project.id;
    $("projectTitle").value = project.name;
    duration = project.duration;
    layers.splice(0, layers.length, ...project.layers);
    $("duration").value = String(duration);
    $("playhead").max = String(duration);
    selectedId = layers[0]?.id || null;
    renderLayers();
    renderProperties();
    setTime(0);
    $("notice").textContent = "Animation project loaded.";
  }

  $("addText").addEventListener("click", () => makeLayer("text"));
  $("addRectangle").addEventListener("click", () => makeLayer("rectangle"));
  $("addCircle").addEventListener("click", () => makeLayer("circle"));
  $("play").addEventListener("click", play);
  $("stop").addEventListener("click", stop);
  $("playhead").addEventListener("input", (event) => setTime(Number(event.target.value)));
  $("duration").addEventListener("input", (event) => {
    duration = Math.max(1, Math.min(30, Number(event.target.value) || 1));
    $("playhead").max = String(duration);
    layers.forEach((layer) => { layer.end = Math.min(layer.end, duration); });
    setTime(Number($("playhead").value));
  });
  $("savedProjects").addEventListener("change", (event) => {
    if (event.target.value) openProject(event.target.value).catch((error) => { $("notice").textContent = error.message; });
  });
  $("saveAnimation").addEventListener("click", () => saveProject().catch((error) => { $("notice").textContent = error.message; }));
  $("exportAnimation").addEventListener("click", () => exportVideo()
    .catch((error) => { $("notice").textContent = error.message; })
    .finally(() => { recording = false; $("exportAnimation").disabled = false; }));

  async function init() {
    if (window.GrationalAdmissionReady && !(await window.GrationalAdmissionReady)) return;
    session = await GrationalDB.getSession();
    if (session) {
      $("notice").textContent = window.GrationalCloudMode
        ? `Working as ${session.username}. Exported videos are in your Grational library.`
        : `Working locally as ${session.username}. Exported videos are available in the video editor.`;
      await loadProjectChoices();
    } else if (window.GrationalCloudMode) {
      $("notice").textContent = "Sign in on Grational to save projects and export videos.";
    }
    makeLayer("text");
  }
  init().catch((error) => { $("notice").textContent = error.message; });
})();
