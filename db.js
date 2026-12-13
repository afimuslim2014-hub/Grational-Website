const GrationalDB = (() => {
  const DB_NAME = "grational-local";
  const DB_VERSION = 2;
  let databasePromise;

  function open() {
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = (event) => {
          const db = request.result;
          if (event.oldVersion < 1) {
            db.createObjectStore("profiles", { keyPath: "id" });
            db.createObjectStore("videos", { keyPath: "id", autoIncrement: true });
            db.createObjectStore("projects", { keyPath: "id", autoIncrement: true });
            db.createObjectStore("session", { keyPath: "id" });
          }
          if (event.oldVersion < 2 && db.objectStoreNames.contains("profiles")) {
            const profiles = request.transaction.objectStore("profiles");
            const cursorRequest = profiles.openCursor();
            cursorRequest.onsuccess = () => {
              const cursor = cursorRequest.result;
              if (!cursor) return;
              const profile = cursor.value;
              if (Object.hasOwn(profile, "password")) {
                delete profile.password;
                cursor.update(profile);
              }
              cursor.continue();
            };
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }
    return databasePromise;
  }

  async function run(storeName, mode, operation) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const request = operation(store);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function hashPassword(password) {
    const bytes = new TextEncoder().encode(password);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  function cloudClient() {
    return window.GrationalSupabase || null;
  }

  async function getLocalSession() {
    const storedSession = await run("session", "readonly", (store) => store.get("current"));
    if (!storedSession) return null;
    const profile = await run("profiles", "readonly", (store) => store.get(storedSession.profileId));
    if (!profile) return null;
    const { password: _password, passwordHash: _hash, ...safe } = profile;
    return safe;
  }

  async function getCloudProfile(session) {
    if (!session) return null;
    const { data: profile, error } = await cloudClient()
      .from("profiles")
      .select("*")
      .eq("id", session.user.id)
      .maybeSingle();
    if (error) throw error;
    return {
      ...(profile || {}),
      id: session.user.id,
      email: session.user.email,
      user: session.user
    };
  }

  return {
    open,
    async addProfile(profile) {
      if (cloudClient()) throw new Error("Use Supabase authentication to create cloud accounts.");
      const { password, ...profileData } = profile;
      const stored = { ...profileData, id: crypto.randomUUID(), passwordHash: await hashPassword(password), createdAt: Date.now() };
      await run("profiles", "readwrite", (store) => store.add(stored));
      const { passwordHash, ...safe } = stored;
      return safe;
    },
    async upsertProfile(profile) {
      if (cloudClient()) {
        const { data, error } = await cloudClient()
          .from("profiles")
          .upsert(profile)
          .select()
          .single();
        if (error) throw error;
        return data;
      }
      await run("profiles", "readwrite", (store) => store.put(profile));
      return profile;
    },
    async getProfileByUsername(username) {
      if (cloudClient()) {
        const { data, error } = await cloudClient()
          .from("profiles")
          .select("*")
          .eq("username", username)
          .maybeSingle();
        if (error) throw error;
        return data;
      }
      const profiles = await run("profiles", "readonly", (store) => store.getAll());
      return profiles.find((profile) => profile.username.toLowerCase() === username.toLowerCase()) || null;
    },
    async authenticate(email, password) {
      if (cloudClient()) {
        const { data, error } = await cloudClient().auth.signInWithPassword({ email, password });
        if (error) throw error;
        return getCloudProfile(data.session);
      }
      const profiles = await run("profiles", "readonly", (store) => store.getAll());
      const passwordHash = await hashPassword(password);
      const profile = profiles.find((item) => item.email.toLowerCase() === email.toLowerCase() && item.passwordHash === passwordHash);
      if (!profile) throw new Error("Email or password is incorrect.");
      await run("session", "readwrite", (store) => store.put({ id: "current", profileId: profile.id }));
      const { password: _password, passwordHash: _hash, ...safe } = profile;
      return safe;
    },
    async getSession() {
      if (cloudClient()) {
        const { data, error } = await cloudClient().auth.getSession();
        if (error) throw error;
        return getCloudProfile(data.session);
      }
      return getLocalSession();
    },
    async signOut() {
      if (cloudClient()) {
        const { error } = await cloudClient().auth.signOut();
        if (error) throw error;
        return;
      }
      await run("session", "readwrite", (store) => store.delete("current"));
    },
    async listProfiles() {
      if (cloudClient()) {
        const { data, error } = await cloudClient().from("profiles").select("*");
        if (error) throw error;
        return data || [];
      }
      const profiles = await run("profiles", "readonly", (store) => store.getAll());
      return profiles.map(({ password: _password, passwordHash: _hash, ...safe }) => safe);
    },
    async addVideo(video) {
      if (cloudClient()) {
        const client = cloudClient();
        const path = video.storage_path || `${video.owner_id}/${crypto.randomUUID()}`;
        const { error: uploadError } = await client.storage
          .from("videos")
          .upload(path, video.blob, { contentType: video.mime_type || video.blob.type, upsert: false });
        if (uploadError) throw uploadError;
        const { data, error } = await client
          .from("videos")
          .insert({
            owner_id: video.owner_id,
            title: video.title,
            uploader_name: video.uploader_name,
            storage_path: path,
            mime_type: video.mime_type || video.blob.type
          })
          .select("id")
          .single();
        if (error) {
          const { error: cleanupError } = await client.storage.from("videos").remove([path]);
          if (cleanupError) throw new Error(`${error.message} Also failed to remove the uploaded file: ${cleanupError.message}`);
          throw error;
        }
        return data.id;
      }
      return run("videos", "readwrite", (store) => store.add({ ...video, createdAt: Date.now() }));
    },
    async listVideos() {
      if (cloudClient()) {
        const client = cloudClient();
        const { data: sessionData, error: sessionError } = await client.auth.getSession();
        if (sessionError) throw sessionError;
        if (!sessionData.session) return [];
        const { data, error } = await client
          .from("videos")
          .select("*")
          .eq("owner_id", sessionData.session.user.id)
          .eq("is_removed", false)
          .order("created_at", { ascending: false });
        if (error) throw error;
        return Promise.all((data || []).map(async (video) => {
          const { data: blob, error: downloadError } = await client.storage
            .from("videos")
            .download(video.storage_path);
          if (downloadError) throw downloadError;
          return { ...video, blob };
        }));
      }
      return run("videos", "readonly", (store) => store.getAll());
    },
    async saveProject(project) {
      if (cloudClient()) {
        const row = {
          ...(project.id ? { id: project.id } : {}),
          owner_id: project.ownerId,
          kind: project.kind,
          name: project.name,
          project_data: project,
          updated_at: new Date().toISOString()
        };
        const { data, error } = await cloudClient()
          .from("projects")
          .upsert(row)
          .select()
          .single();
        if (error) throw error;
        return { ...data.project_data, id: data.id };
      }
      if (project.id) {
        await run("projects", "readwrite", (store) => store.put(project));
        return project;
      }
      const id = await run("projects", "readwrite", (store) => store.add(project));
      return { ...project, id };
    },
    async listProjects(ownerId) {
      if (cloudClient()) {
        const { data, error } = await cloudClient()
          .from("projects")
          .select("id,project_data")
          .eq("owner_id", ownerId);
        if (error) throw error;
        return (data || []).map((row) => ({ ...row.project_data, id: row.id }));
      }
      const projects = await run("projects", "readonly", (store) => store.getAll());
      return projects.filter((project) => project.ownerId === ownerId);
    },
    getLocalSession,
    async listLocalVideos(ownerId) {
      const videos = await run("videos", "readonly", (store) => store.getAll());
      return videos.filter((video) => video.owner_id === ownerId);
    },
    async listLocalProjects(ownerId) {
      const projects = await run("projects", "readonly", (store) => store.getAll());
      return projects.filter((project) => project.ownerId === ownerId);
    }
  };
})();
