(() => {
  const client = () => window.GrationalSupabase || null;
  const status = (message, isError = false) => {
    const element = document.getElementById("pageStatus");
    if (!element) return;
    element.textContent = message;
    element.classList.toggle("error", isError);
  };

  async function requireVerifiedSession() {
    if (!window.GrationalCloudMode || !client()) {
      status("Shared elections require Supabase. Configure supabase-config.js and apply the database migration.", true);
      return null;
    }
    if (window.GrationalAdmissionReady && !(await window.GrationalAdmissionReady)) return null;
    const { data, error } = await client().auth.getSession();
    if (error) {
      status(error.message, true);
      return null;
    }
    if (!data.session) {
      status("Sign in with a verified Grational account to continue. ", true);
      const link = document.createElement("a");
      link.href = "./index.html#account";
      link.textContent = "Open account sign-in";
      document.getElementById("pageStatus").appendChild(link);
      return null;
    }
    if (!data.session.user.email_confirmed_at) {
      status("Verify your email before participating.", true);
      return null;
    }
    const { data: valid, error: validationError } = await client().rpc("current_session_is_valid");
    if (validationError || !valid) {
      status(validationError?.message || "A moderator required this account to sign in again.", true);
      return null;
    }
    return data.session;
  }

  async function getRoles() {
    const { data, error } = await client().rpc("current_user_roles");
    if (error) throw error;
    return data || [];
  }

  window.GrationalGovernance = {
    client,
    status,
    requireVerifiedSession,
    getRoles,
    escape(value) {
      return String(value ?? "").replace(/[&<>"']/g, (character) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
      })[character]);
    },
    date(value) {
      return new Date(value).toLocaleString();
    }
  };
})();
