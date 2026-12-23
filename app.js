// ===== CẤU HÌNH SUPABASE =====
const SUPABASE_URL = "https://twnskknrsrvxlaciuubh.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_hKkNLnOeNDddA0f0iudroA__ezcU4MV";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Biến lưu trữ tạm trong bộ nhớ
let allPosts = [];
let currentUser = null;
let currentProfile = null;
let activeCategory = "all";
let activePostId = null;
let editingPostId = null; // Lưu ID bài đang sửa

function getEmbedUrl(url) {
  if (!url) return null;
  const ytMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/);
  if (ytMatch) return `https://www.youtube.com/embed/${ytMatch[1]}`;
  return url;
}

const CAT_LABELS = {
  tho: "Thơ",
  van: "Văn",
  truyen: "Truyện ngắn",
  truyen_dai: "Truyện dài",
  status: "Status",
  nhac: "Nhạc",
  clip: "Clip hát"
};

function formatDate(iso) {
  return new Date(iso).toLocaleDateString("vi-VN");
}

function escapeHtml(str = "") {
  return str.replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
}

// ===================================================
// 1. LOGIC TRANG ĐĂNG NHẬP & ĐĂNG KÝ (login.html)
// ===================================================
const loginForm = document.getElementById("loginForm");
const signupForm = document.getElementById("signupForm");

if (loginForm && signupForm) {
  const tabLogin = document.getElementById("tabLogin");
  const tabSignup = document.getElementById("tabSignup");
  const errBox = document.getElementById("loginError");
  const okBox = document.getElementById("loginSuccess");

  tabLogin.addEventListener("click", () => {
    tabLogin.classList.add("active");
    tabSignup.classList.remove("active");
    loginForm.style.display = "block";
    signupForm.style.display = "none";
    errBox.style.display = "none";
    okBox.style.display = "none";
  });

  tabSignup.addEventListener("click", () => {
    tabSignup.classList.add("active");
    tabLogin.classList.remove("active");
    signupForm.style.display = "block";
    loginForm.style.display = "none";
    errBox.style.display = "none";
    okBox.style.display = "none";
  });

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("loginBtn");
    errBox.style.display = "none";
    okBox.style.display = "none";
    btn.disabled = true;
    btn.textContent = "Đang kiểm tra...";

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      errBox.textContent = "Sai email hoặc mật khẩu. Vui lòng thử lại!";
      errBox.style.display = "block";
      btn.disabled = false;
      btn.textContent = "Đăng nhập";
      return;
    }

    const { data: profile, error: profErr } = await sb
      .from("profiles")
      .select("*")
      .eq("id", data.user.id)
      .single();

    if (profErr || !profile || !profile.is_approved) {
      await sb.auth.signOut();
      errBox.textContent = "Tài khoản của bạn chưa được duyệt hoặc đang tạm khóa.";
      errBox.style.display = "block";
      btn.disabled = false;
      btn.textContent = "Đăng nhập";
      return;
    }

    if (profile.plan !== "lifetime" && profile.expires_at && new Date() > new Date(profile.expires_at)) {
      await sb.auth.signOut();
      errBox.textContent = "Tài khoản dùng thử 30 ngày đã hết hạn. Vui lòng liên hệ Admin để nâng cấp trọn đời!";
      errBox.style.display = "block";
      btn.disabled = false;
      btn.textContent = "Đăng nhập";
      return;
    }

    await sb.from("profiles")
      .update({ last_login_at: new Date().toISOString() })
      .eq("id", data.user.id);

    window.location.href = "index.html";
  });

  signupForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("signupBtn");
    errBox.style.display = "none";
    okBox.style.display = "none";
    btn.disabled = true;
    btn.textContent = "Đang tạo tài khoản...";

    const displayName = document.getElementById("signupName").value.trim();
    const email = document.getElementById("signupEmail").value.trim();
    const password = document.getElementById("signupPassword").value;

    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName } }
    });

    btn.disabled = false;
    btn.textContent = "Tạo tài khoản dùng thử 30 ngày";

    if (error) {
      errBox.textContent = "Không thể đăng ký: " + error.message;
      errBox.style.display = "block";
      return;
    }

    if (data.session) {
      window.location.href = "index.html";
    } else {
      okBox.textContent = "Đăng ký thành công! Vui lòng kiểm tra email xác nhận trước khi đăng nhập.";
      okBox.style.display = "block";
      signupForm.reset();
    }
  });
}

// ===================================================
// 2. LOGIC TRANG CHÍNH (index.html)
// ===================================================
const postsGrid = document.getElementById("postsGrid");
if (postsGrid) {
  initApp();
}

async function initApp() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) {
    window.location.href = "login.html";
    return;
  }

  currentUser = session.user;
  const { data: profile } = await sb
    .from("profiles")
    .select("*")
    .eq("id", currentUser.id)
    .single();

  if (!profile || !profile.is_approved) {
    await sb.auth.signOut();
    window.location.href = "login.html";
    return;
  }

  currentProfile = profile;

  const newPostBtn = document.getElementById("openNewPostBtn");
  if (newPostBtn && profile.role !== "admin") {
    newPostBtn.style.display = "none";
  }

  document.getElementById("userName").textContent = profile.display_name;
  document.getElementById("welcomeTitle").textContent =
    `Chào ${profile.display_name}! Hôm nay bạn muốn chia sẻ điều gì?`;

  bindEvents();
  await loadPosts();
}

async function loadPosts() {
  const { data, error } = await sb
    .from("posts")
    .select("*, profiles(display_name), comments(count)")
    .order("is_pinned", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    postsGrid.innerHTML = `<div class="empty-state">Lỗi tải dữ liệu: ${escapeHtml(error.message)}</div>`;
    return;
  }

  allPosts = data || [];
  renderPosts();
}

function renderPosts() {
  const keyword = document.getElementById("searchInput").value.trim().toLowerCase();

  // Cập nhật gợi ý tên bộ truyện đã từng đăng
  const datalist = document.getElementById("seriesSuggestions");
  if (datalist) {
    const uniqueSeries = [...new Set(allPosts.map((p) => p.series_title).filter(Boolean))];
    datalist.innerHTML = uniqueSeries.map((name) => `<option value="${escapeHtml(name)}"></option>`).join("");
  }

  const filtered = allPosts.filter((p) => {
    const matchCat =
      activeCategory === "all" ||
      (activeCategory === "van"
        ? (p.category === "van" || p.category === "truyen" || p.category === "truyen_dai")
        : p.category === activeCategory);
    const authorName = p.profiles?.display_name || "";
    const matchSearch =
      !keyword ||
      p.title.toLowerCase().includes(keyword) ||
      (p.content || "").toLowerCase().includes(keyword) ||
      (p.series_title || "").toLowerCase().includes(keyword) ||
      authorName.toLowerCase().includes(keyword);
    return matchCat && matchSearch;
  });

  document.getElementById("postCountPill").textContent = `${filtered.length} bài viết`;

  const dailyStatusEl = document.getElementById("dailyStatus");
  const latestStatus = allPosts.find((p) => p.category === "status");
  if (dailyStatusEl && latestStatus) {
    dailyStatusEl.textContent =
      `“${latestStatus.content || latestStatus.title}” — ${latestStatus.profiles?.display_name || "Admin"} (${formatDate(latestStatus.created_at)})`;
  }

  if (filtered.length === 0) {
    postsGrid.innerHTML = `<div class="empty-state">Chưa có bài viết nào ở mục này. Hãy là người đầu tiên đăng bài nhé!</div>`;
    return;
  }

  postsGrid.innerHTML = filtered.map((p) => {
    const author = escapeHtml(p.profiles?.display_name || "Thành viên");
    const badgeClass = `badge badge-${p.category}`;
    const catName = CAT_LABELS[p.category] || p.category;
    const isPoem = p.category === "tho" ? "is-poem" : "";
    const embedUrl = getEmbedUrl(p.media_url);
    const commentCount = p.comments?.[0]?.count || 0;
    const seriesBadge = (p.series_title && p.chapter_number)
      ? `<div class="series-tag">📖 ${escapeHtml(p.series_title)} &bull; Chương ${p.chapter_number}</div>`
      : (p.series_title ? `<div class="series-tag">📖 ${escapeHtml(p.series_title)}</div>` : "");

    let mediaHtml = "";
    if (embedUrl && (p.category === "clip" || p.category === "nhac")) {
      if (embedUrl.endsWith(".mp3")) {
        mediaHtml = `<audio controls style="width:100%" src="${escapeHtml(embedUrl)}"></audio>`;
      } else {
        mediaHtml = `<iframe class="media-embed" src="${escapeHtml(embedUrl)}" allowfullscreen loading="lazy"></iframe>`;
      }
    }

    return `
      <article class="card">
        <div class="card-meta-top">
          <span class="${badgeClass}">${catName}</span>
          ${p.is_pinned ? `<span title="Đã ghim">📌</span>` : ""}
        </div>
        ${seriesBadge}
        <h3 class="card-title" onclick="openDetail(${p.id})">${escapeHtml(p.title)}</h3>
        <div class="card-author">${author} &bull; ${formatDate(p.created_at)}</div>
        ${mediaHtml}
        ${p.content ? `<div class="card-snippet ${isPoem}">${escapeHtml(p.content)}</div>` : ""}
        <div class="card-footer">
          <div class="card-actions">
            <button class="action-link" onclick="openDetail(${p.id})">
              💬 ${commentCount > 0 ? `${commentCount} bình luận` : "Bình luận"}
            </button>
          </div>
          <button class="action-link" onclick="openDetail(${p.id})">Xem chi tiết &rarr;</button>
        </div>
      </article>
    `;
  }).join("");
}

function bindEvents() {
  document.getElementById("logoutBtn").addEventListener("click", async () => {
    await sb.auth.signOut();
    window.location.href = "login.html";
  });

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeCategory = btn.dataset.cat;
      renderPosts();
    });
  });

  document.getElementById("searchInput").addEventListener("input", renderPosts);

  const postCatSelect = document.getElementById("postCategory");
  const seriesFields = document.getElementById("seriesFields");
  if (postCatSelect && seriesFields) {
    postCatSelect.addEventListener("change", () => {
      seriesFields.style.display = postCatSelect.value === "truyen_dai" ? "block" : "none";
    });
  }

  // Mở modal Đăng bài mới
  document.getElementById("openNewPostBtn").addEventListener("click", () => {
    editingPostId = null;
    document.getElementById("newPostForm").reset();
    if (seriesFields) seriesFields.style.display = "none";
    document.querySelector("#newPostModal h3").textContent = "Đăng bài mới";
    document.getElementById("submitPostBtn").textContent = "Đăng lên Góc Nhỏ";
    document.getElementById("newPostModal").classList.add("open");
  });

  // Đóng modal
  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById(btn.dataset.close).classList.remove("open");
    });
  });

  // Nút Sửa bài (chỉ Admin thấy)
  const editPostBtn = document.getElementById("editPostBtn");
  if (editPostBtn) {
    editPostBtn.addEventListener("click", () => {
      const post = allPosts.find((p) => p.id === activePostId);
      if (!post) return;
      editingPostId = post.id;

      document.getElementById("postTitle").value = post.title || "";
      document.getElementById("postCategory").value = post.category || "tho";
      document.getElementById("postMediaUrl").value = post.media_url || "";
      document.getElementById("postContent").value = post.content || "";
      document.getElementById("postSeriesTitle").value = post.series_title || "";
      document.getElementById("postChapterNumber").value = post.chapter_number || "";
      if (seriesFields) {
        seriesFields.style.display = post.category === "truyen_dai" ? "block" : "none";
      }

      document.querySelector("#newPostModal h3").textContent = "Chỉnh sửa bài viết";
      document.getElementById("submitPostBtn").textContent = "Lưu thay đổi";

      document.getElementById("detailModal").classList.remove("open");
      document.getElementById("newPostModal").classList.add("open");
    });
  }

  // Nút Xóa bài (chỉ Admin thấy)
  const deletePostBtn = document.getElementById("deletePostBtn");
  if (deletePostBtn) {
    deletePostBtn.addEventListener("click", async () => {
      if (!activePostId) return;
      if (!confirm("Bạn có chắc muốn xóa bài viết này khỏi Góc Nhỏ không?")) return;

      const { error } = await sb.from("posts").delete().eq("id", activePostId);
      if (error) {
        alert("Không thể xóa bài: " + error.message);
        return;
      }

      document.getElementById("detailModal").classList.remove("open");
      activePostId = null;
      await loadPosts();
    });
  }

  // Submit form: tự phân biệt ĐĂNG MỚI hay LƯU SỬA
  document.getElementById("newPostForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("submitPostBtn");
    btn.disabled = true;
    btn.textContent = editingPostId ? "Đang lưu..." : "Đang đăng...";

    const isSeries = document.getElementById("postCategory").value === "truyen_dai";
    const payload = {
      title: document.getElementById("postTitle").value.trim(),
      category: document.getElementById("postCategory").value,
      media_url: document.getElementById("postMediaUrl").value.trim() || null,
      content: document.getElementById("postContent").value.trim() || null,
      series_title: isSeries ? (document.getElementById("postSeriesTitle").value.trim() || null) : null,
      chapter_number: isSeries ? (parseInt(document.getElementById("postChapterNumber").value, 10) || null) : null
    };

    let error;
    if (editingPostId) {
      ({ error } = await sb.from("posts").update(payload).eq("id", editingPostId));
    } else {
      payload.author_id = currentUser.id;
      ({ error } = await sb.from("posts").insert([payload]));
    }

    btn.disabled = false;
    btn.textContent = editingPostId ? "Lưu thay đổi" : "Đăng lên Góc Nhỏ";

    if (error) {
      alert("Thao tác thất bại: " + error.message);
      return;
    }

    editingPostId = null;
    document.getElementById("newPostForm").reset();
    if (seriesFields) seriesFields.style.display = "none";
    document.getElementById("newPostModal").classList.remove("open");
    await loadPosts();
  });

  // Gửi bình luận
  document.getElementById("commentForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = document.getElementById("commentInput");
    const text = input.value.trim();
    if (!text || !activePostId) return;

    const { error } = await sb.from("comments").insert([{
      post_id: activePostId,
      user_id: currentUser.id,
      comment_text: text
    }]);

    if (!error) {
      input.value = "";
      await loadComments(activePostId);

      // Cập nhật số đếm bình luận ngay trên thẻ bài viết
      const targetPost = allPosts.find((p) => p.id === activePostId);
      if (targetPost) {
        targetPost.comments = [{ count: (targetPost.comments?.[0]?.count || 0) + 1 }];
        renderPosts();
      }
    }
  });
}

window.openDetail = async function (postId) {
  const post = allPosts.find((p) => p.id === postId);
  if (!post) return;
  activePostId = postId;

  document.getElementById("detailTitle").textContent = post.title;
  document.getElementById("detailMeta").textContent =
    `${post.profiles?.display_name || "Thành viên"} • ${formatDate(post.created_at)}`;
  document.getElementById("detailContent").textContent = post.content || "";

  // Hiện nút Sửa / Xóa chỉ cho Admin
  const adminActions = document.getElementById("detailAdminActions");
  if (adminActions) {
    adminActions.style.display = currentProfile?.role === "admin" ? "flex" : "none";
  }

  const mediaBox = document.getElementById("detailMedia");
  const embedUrl = getEmbedUrl(post.media_url);
  if (embedUrl) {
    mediaBox.innerHTML = embedUrl.endsWith(".mp3")
      ? `<audio controls style="width:100%" src="${escapeHtml(embedUrl)}"></audio>`
      : `<iframe class="media-embed" src="${escapeHtml(embedUrl)}" allowfullscreen></iframe>`;
  } else {
    mediaBox.innerHTML = "";
  }

  // Điều hướng chương cho Truyện dài
  const chapterNav = document.getElementById("chapterNav");
  if (chapterNav) {
    if (post.category === "truyen_dai" && post.series_title) {
      const chapters = allPosts
        .filter((p) => p.category === "truyen_dai" && p.series_title === post.series_title)
        .sort((a, b) => (a.chapter_number || 0) - (b.chapter_number || 0));

      const idx = chapters.findIndex((c) => c.id === post.id);
      const prev = idx > 0 ? chapters[idx - 1] : null;
      const next = idx < chapters.length - 1 ? chapters[idx + 1] : null;

      chapterNav.style.display = "flex";
      chapterNav.innerHTML = `
        <div style="font-size:13px; color:#64748b;">
          Bộ truyện: <strong>${escapeHtml(post.series_title)}</strong> (Chương ${post.chapter_number || "?"} / ${chapters.length})
        </div>
        <div class="chapter-nav-buttons">
          ${prev ? `<button type="button" class="btn btn-outline" onclick="openDetail(${prev.id})">&larr; Chương ${prev.chapter_number || ""}</button>` : `<span></span>`}
          ${next ? `<button type="button" class="btn btn-primary" onclick="openDetail(${next.id})">Chương ${next.chapter_number || ""} &rarr;</button>` : `<span></span>`}
        </div>
      `;
    } else {
      chapterNav.style.display = "none";
      chapterNav.innerHTML = "";
    }
  }

  document.getElementById("detailModal").classList.add("open");
  await loadComments(postId);
};

async function loadComments(postId) {
  const list = document.getElementById("commentsList");
  list.innerHTML = `<div style="font-size:13px; color:#64748b;">Đang tải bình luận...</div>`;

  const { data } = await sb
    .from("comments")
    .select("*, profiles(display_name)")
    .eq("post_id", postId)
    .order("created_at", { ascending: true });

  if (!data || data.length === 0) {
    list.innerHTML = `<div style="font-size:13px; color:#64748b;">Chưa có bình luận nào.</div>`;
    return;
  }

  const isAdmin = currentProfile?.role === "admin";

  list.innerHTML = data.map((c) => `
    <div class="comment-item" style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px;">
      <div>
        <strong>${escapeHtml(c.profiles?.display_name || "Thành viên")}</strong>
        <div style="margin-top:2px;">${escapeHtml(c.comment_text)}</div>
      </div>
      ${(isAdmin || c.user_id === currentUser?.id) ? `
        <div style="display:flex; gap:8px; white-space:nowrap;">
          <button class="action-link" style="font-size:12px;" onclick="editComment(${c.id}, '${encodeURIComponent(c.comment_text)}')">
            Sửa
          </button>
          <button class="action-link" style="color:#dc2626; font-size:12px;" onclick="deleteComment(${c.id})">
            Xóa
          </button>
        </div>
      ` : ""}
    </div>
  `).join("");
}

window.editComment = async function (commentId, encodedOldText) {
  const oldText = decodeURIComponent(encodedOldText);
  const newText = prompt("Sửa nội dung bình luận:", oldText);
  if (newText === null) return;
  const trimmed = newText.trim();
  if (!trimmed) return;

  const { error } = await sb
    .from("comments")
    .update({ comment_text: trimmed })
    .eq("id", commentId);

  if (error) {
    alert("Không thể sửa bình luận: " + error.message);
    return;
  }

  await loadComments(activePostId);
};

window.deleteComment = async function (commentId) {
  if (!confirm("Bạn có chắc muốn xóa bình luận này không?")) return;

  const { error } = await sb
    .from("comments")
    .delete()
    .eq("id", commentId);

  if (error) {
    alert("Không thể xóa bình luận: " + error.message);
    return;
  }

  await loadComments(activePostId);

  // Cập nhật số đếm bình luận ngay trên thẻ bài viết
  const targetPost = allPosts.find((p) => p.id === activePostId);
  if (targetPost) {
    const current = targetPost.comments?.[0]?.count || 0;
    targetPost.comments = [{ count: Math.max(0, current - 1) }];
    renderPosts();
  }
};
