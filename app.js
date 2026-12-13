(() => {
  const storageBlobs = new Map();
  let authCallback = null;

  function createQuery(table) {
    const filters = [];
    let sort = null;
    let limitCount = null;

    const builder = {
      select() {
        return builder;
      },
      eq(column, value) {
        filters.push([column, value]);
        return builder;
      },
      order(column, options = {}) {
        sort = [column, options.ascending !== false];
        return builder;
      },
      limit(count) {
        limitCount = count;
        return builder;
      },
      then(resolve, reject) {
        builder.execute().then(resolve, reject);
      },
      async execute() {
        let rows = table === "profiles"
          ? await GrationalDB.listProfiles()
          : await GrationalDB.listVideos();
        if (table === "videos") {
          rows.forEach((row) => {
            if (row.blob) storageBlobs.set(row.storage_path, row.blob);
          });
        }
        for (const [column, value] of filters) {
          rows = rows.filter((row) => row[column] === value);
        }
        if (sort) {
          const [column, ascending] = sort;
          rows.sort((a, b) => {
            const left = a[column] ?? "";
            const right = b[column] ?? "";
            return (left > right ? 1 : left < right ? -1 : 0) * (ascending ? 1 : -1);
          });
        }
        if (limitCount) rows = rows.slice(0, limitCount);
        return { data: rows, error: null };
      },
      async maybeSingle() {
        const result = await builder.execute();
        return { data: result.data[0] || null, error: result.error };
      },
      async insert(values) {
        if (table === "videos") {
          await GrationalDB.addVideo({ ...values, blob: storageBlobs.get(values.storage_path) });
          return { data: [values], error: null };
        }
        return { data: null, error: new Error("This local table does not support inserts.") };
      },
      async upsert(values) {
        if (table === "profiles") {
          const existing = await GrationalDB.getProfileByUsername(values.username);
          let profile = existing && existing.id === values.id
            ? { ...existing, ...values }
            : await GrationalDB.addProfile({
                email: values.email || "",
                password: "",
                username: values.username,
                display_name: values.display_name,
                bio: values.bio || ""
              });
          if (existing && existing.id === values.id) {
            await GrationalDB.upsertProfile(profile);
          }
          return { data: profile, error: null };
        }
        return { data: null, error: new Error("Unsupported upsert.") };
      }
    };
    return builder;
  }

  const auth = {
    async getSession() {
      const profile = await GrationalDB.getSession();
      return { data: { session: profile ? { user: { id: profile.id, email: profile.email, user_metadata: profile } } : null } };
    },
    async signUp({ email, password, options }) {
      const existing = await GrationalDB.listProfiles();
      if (existing.some((profile) => profile.email.toLowerCase() === email.toLowerCase())) {
        throw new Error("An account with this email already exists.");
      }
      if (existing.some((profile) => profile.username.toLowerCase() === (options?.data?.username || "").toLowerCase())) {
        throw new Error("That username is already taken.");
      }
      const profile = await GrationalDB.addProfile({
        email,
        password,
        username: options?.data?.username || email.split("@")[0],
        display_name: options?.data?.display_name || options?.data?.username || email.split("@")[0],
        bio: options?.data?.bio || ""
      });
      await GrationalDB.authenticate(email, password);
      if (authCallback) authCallback("SIGNED_IN", { user: { id: profile.id, email, user_metadata: profile } });
      return { data: { session: { user: { id: profile.id, email, user_metadata: profile } } }, error: null };
    },
    async signInWithPassword({ email, password }) {
      const profile = await GrationalDB.authenticate(email, password);
      const session = { user: { id: profile.id, email: profile.email, user_metadata: profile } };
      if (authCallback) authCallback("SIGNED_IN", session);
      return { data: { session }, error: null };
    },
    async signInWithOAuth() {
      return { error: new Error("GitHub sign-in is not available in local-only mode.") };
    },
    async signOut() {
      await GrationalDB.signOut();
      if (authCallback) authCallback("SIGNED_OUT", null);
      return { error: null };
    },
    onAuthStateChange(callback) {
      authCallback = callback;
      return { data: { subscription: { unsubscribe() { authCallback = null; } } } };
    }
  };

  const storage = {
    from() {
      return {
        async upload(path, blob) {
          storageBlobs.set(path, blob);
          return { data: { path }, error: null };
        },
        getPublicUrl(path) {
          const blob = storageBlobs.get(path);
          return { data: { publicUrl: blob ? URL.createObjectURL(blob) : "" } };
        }
      };
    }
  };

  window.supabase = {
    createClient() {
      return {
        auth,
        storage,
        from: (table) => createQuery(table)
      };
    }
  };
})();
