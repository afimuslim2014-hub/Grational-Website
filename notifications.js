(() => {
  const client = window.GrationalSupabase;
  const statusElement = document.getElementById("notificationStatus");
  const list = document.getElementById("notificationList");

  function showStatus(message, isError = false) {
    statusElement.textContent = message;
    statusElement.classList.toggle("error", isError);
  }

  async function loadNotifications() {
    const { data: notifications, error } = await client
      .from("notifications")
      .select("id,type,title,body,created_at,read_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;

    list.replaceChildren();
    if (!notifications?.length) {
      showStatus("You don’t have any notifications yet.");
      return;
    }

    notifications.forEach((notification) => {
      const article = document.createElement("article");
      article.className = notification.read_at ? "notification" : "notification unread";
      const title = document.createElement("h2");
      title.textContent = notification.title;
      const date = document.createElement("time");
      date.dateTime = notification.created_at;
      date.textContent = new Date(notification.created_at).toLocaleString();
      const body = document.createElement("p");
      body.className = "notification-body";
      body.textContent = notification.body;
      article.append(title, date, body);

      if (!notification.read_at) {
        const markRead = document.createElement("button");
        markRead.type = "button";
        markRead.textContent = "Mark as read";
        markRead.addEventListener("click", async () => {
          markRead.disabled = true;
          try {
            const { error: updateError } = await client.from("notifications")
              .update({ read_at: new Date().toISOString() })
              .eq("id", notification.id)
              .is("read_at", null);
            if (updateError) throw updateError;
            await loadNotifications();
          } catch (error) {
            showStatus(error.message || "Could not update this notification.", true);
            markRead.disabled = false;
          }
        });
        article.appendChild(markRead);
      }
      list.appendChild(article);
    });
    showStatus(`${notifications.length} notification${notifications.length === 1 ? "" : "s"}.`);
  }

  async function init() {
    if (!window.GrationalCloudMode || !client) {
      showStatus("Shared notifications require a configured Supabase account.", true);
      return;
    }
    if (window.GrationalAdmissionReady && !(await window.GrationalAdmissionReady)) return;
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    if (!data.session) {
      showStatus("Sign in to view your notifications. ");
      const link = document.createElement("a");
      link.href = "./index.html#account";
      link.textContent = "Open account sign-in";
      statusElement.appendChild(link);
      return;
    }
    const { data: valid, error: validationError } = await client.rpc("current_session_is_valid");
    if (validationError) throw validationError;
    if (!valid) {
      showStatus("This session is no longer active. Sign in again to view notifications.", true);
      return;
    }
    await loadNotifications();
  }

  init().catch((error) => showStatus(error.message || "Could not load notifications.", true));
})();
