const GrationalDB = (() => {
  const DB_NAME = "grational-local";
  let databasePromise;

  function open() {
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          db.createObjectStore("profiles", { keyPath: "id" });
          db.createObjectStore("videos", { keyPath: "id", autoIncrement: true });
          db.createObjectStore("projects", { keyPath: "id", autoIncrement: true });
          db.createObjectStore("session", { keyPath: "id" });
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

  return {
    open,
    async addProfile(profile) {
      const stored = { ...profile, id: crypto.randomUUID(), passwordHash: await hashPassword(profile.password), createdAt: Date.now() };
      await run("profiles", "readwrite", (store) => store.add(stored));
      const { password, passwordHash, ...safe } = stored;
      return safe;
    },
    async upsertProfile(profile) {
      await run("profiles", "readwrite", (store) => store.put(profile));
      return profile;
    },
    async getProfileByUsername(username) {
      const profiles = await run("profiles", "readonly", (store) => store.getAll());
      return profiles.find((profile) => profile.username.toLowerCase() === username.toLowerCase()) || null;
    },
    async authenticate(email, password) {
      const profiles = await run("profiles", "readonly", (store) => store.getAll());
      const passwordHash = await hashPassword(password);
      const profile = profiles.find((item) => item.email.toLowerCase() === email.toLowerCase() && item.passwordHash === passwordHash);
      if (!profile) throw new Error("Email or password is incorrect.");
      await run("session", "readwrite", (store) => store.put({ id: "current", profileId: profile.id }));
      const { passwordHash: _hash, ...safe } = profile;
      return safe;
    },
    async getSession() {
      const session = await run("session", "readonly", (store) => store.get("current"));
      if (!session) return null;
      const profile = await run("profiles", "readonly", (store) => store.get(session.profileId));
      if (!profile) return null;
      const { passwordHash: _hash, ...safe } = profile;
      return safe;
    },
    async signOut() {
      await run("session", "readwrite", (store) => store.delete("current"));
    },
    async listProfiles() {
      const profiles = await run("profiles", "readonly", (store) => store.getAll());
      return profiles.map(({ passwordHash, ...safe }) => safe);
    },
    async addVideo(video) {
      return run("videos", "readwrite", (store) => store.add({ ...video, createdAt: Date.now() }));
    },
    async listVideos() {
      return run("videos", "readonly", (store) => store.getAll());
    },
    async saveProject(project) {
      if (project.id) return run("projects", "readwrite", (store) => store.put(project));
      const id = await run("projects", "readwrite", (store) => store.add(project));
      return { ...project, id };
    },
    async listProjects(ownerId) {
      const projects = await run("projects", "readonly", (store) => store.getAll());
      return projects.filter((project) => project.ownerId === ownerId);
    }
  };
})();
