// ===== CẤU HÌNH SUPABASE =====
const SUPABASE_URL = "https://twnskknrsrvxlaciuubh.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_hKkNLnOeNDddA0f0iudroA__ezcU4MV"; //"DAN_ANON_PUBLIC_KEY_CUA_BAN_VAO_DAY";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Biến lưu trữ tạm trong bộ nhớ để lọc cực nhanh
let allPosts = [];
let currentUser = null;
let currentProfile = null;
let activeCategory = "all";
let activePostId = null;

// Hàm chuyển link YouTube thường thành link nhúng Embed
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
  nhac: "Nhạc",
  clip: "Clip hát"
  status: "Status"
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

  // Chuyển đổi giữa tab Đăng nhập và Đăng ký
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

  // Xử lý Đăng nhập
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

    // Kiểm tra hạn 30 ngày nếu không phải gói trọn đời
    if (profile.plan !== "lifetime" && profile.expires_at && new Date() > new Date(profile.expires_at)) {
      await sb.auth.signOut();
      errBox.textContent = "Tài khoản dùng thử 30 ngày đã hết hạn. Vui lòng liên hệ Admin để nâng cấp trọn đời!";
      errBox.style.display = "block";
      btn.disabled = false;
      btn.textContent = "Đăng nhập";
      return;
    }

    // Ghi nhận thời điểm đăng nhập mới nhất
    await sb.from("profiles")
      .update({ last_login_at: new Date().toISOString() })
      .eq("id", data.user.id);

    window.location.href = "index.html";
  });

  // Xử lý Đăng ký mới (tự động cấp 30 ngày)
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
      options: {
        data: { display_name: displayName }
      }
    });

    btn.disabled = false;
    btn.textContent = "Tạo tài khoản dùng thử 30 ngày";

    if (error) {
      errBox.textContent = "Không thể đăng ký: " + error.message;
      errBox.style.display = "block";
      return;
    }

    // Nếu tắt Confirm email trên Supabase thì session có luôn -> vào thẳng trang chính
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
  // Bảo vệ trang: chưa đăng nhập -> đẩy về login.html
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
  document.getElementById("userName").textContent = profile.display_name;
  document.getElementById("welcomeTitle").textContent =
    `Chào ${profile.display_name}! Hôm nay bạn muốn chia sẻ điều gì?`;

  bindEvents();
  await loadPosts();
}

async function loadPosts() {
  const { data, error } = await sb
    .from("posts")
    .select("*, profiles(display_name)")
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

  const filtered = allPosts.filter((p) => {
    const matchCat =
      activeCategory === "all" ||
      (activeCategory === "van" ? (p.category === "van" || p.category === "truyen") : p.category === activeCategory);
    const authorName = p.profiles?.display_name || "";
    const matchSearch =
      !keyword ||
      p.title.toLowerCase().includes(keyword) ||
      (p.content || "").toLowerCase().includes(keyword) ||
      authorName.toLowerCase().includes(keyword);
    return matchCat && matchSearch;
  });

  document.getElementById("postCountPill").textContent = `${filtered.length} bài viết`;

  const latestStatus = allPosts.find((p) => p.category === "status");
  if (latestStatus) {
  document.getElementById("dailyStatus").textContent =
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
        <h3 class="card-title" onclick="openDetail(${p.id})">${escapeHtml(p.title)}</h3>
        <div class="card-author">${author} &bull; ${formatDate(p.created_at)}</div>
        ${mediaHtml}
        ${p.content ? `<div class="card-snippet ${isPoem}">${escapeHtml(p.content)}</div>` : ""}
        <div class="card-footer">
          <div class="card-actions">
            <button class="action-link" onclick="openDetail(${p.id})">💬 Bình luận</button>
          </div>
          <button class="action-link" onclick="openDetail(${p.id})">Xem chi tiết &rarr;</button>
        </div>
      </article>
    `;
  }).join("");
}

function bindEvents() {
  // Đăng xuất
  document.getElementById("logoutBtn").addEventListener("click", async () => {
    await sb.auth.signOut();
    window.location.href = "login.html";
  });

  // Lọc chuyên mục
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeCategory = btn.dataset.cat;
      renderPosts();
    });
  });

  // Tìm kiếm nhanh
  document.getElementById("searchInput").addEventListener("input", renderPosts);

  // Mở / đóng Modal
  document.getElementById("openNewPostBtn").addEventListener("click", () => {
    document.getElementById("newPostModal").classList.add("open");
  });

  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById(btn.dataset.close).classList.remove("open");
    });
  });

  // Gửi bài mới
  document.getElementById("newPostForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("submitPostBtn");
    btn.disabled = true;
    btn.textContent = "Đang đăng...";

    const payload = {
      title: document.getElementById("postTitle").value.trim(),
      category: document.getElementById("postCategory").value,
      media_url: document.getElementById("postMediaUrl").value.trim() || null,
      content: document.getElementById("postContent").value.trim() || null,
      author_id: currentUser.id
    };

    const { error } = await sb.from("posts").insert([payload]);
    btn.disabled = false;
    btn.textContent = "Đăng lên Góc Nhỏ";

    if (error) {
      alert("Không thể đăng bài: " + error.message);
      return;
    }

    document.getElementById("newPostForm").reset();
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
    }
  });
}

// Mở modal xem chi tiết bài & bình luận
window.openDetail = async function (postId) {
  const post = allPosts.find((p) => p.id === postId);
  if (!post) return;
  activePostId = postId;

  document.getElementById("detailTitle").textContent = post.title;
  document.getElementById("detailMeta").textContent =
    `${post.profiles?.display_name || "Thành viên"} • ${formatDate(post.created_at)}`;
  document.getElementById("detailContent").textContent = post.content || "";

  const mediaBox = document.getElementById("detailMedia");
  const embedUrl = getEmbedUrl(post.media_url);
  if (embedUrl) {
    mediaBox.innerHTML = embedUrl.endsWith(".mp3")
      ? `<audio controls style="width:100%" src="${escapeHtml(embedUrl)}"></audio>`
      : `<iframe class="media-embed" src="${escapeHtml(embedUrl)}" allowfullscreen></iframe>`;
  } else {
    mediaBox.innerHTML = "";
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

  list.innerHTML = data.map((c) => `
    <div class="comment-item">
      <strong>${escapeHtml(c.profiles?.display_name || "Thành viên")}</strong>
      <div style="margin-top:2px;">${escapeHtml(c.comment_text)}</div>
    </div>
  `).join("");
}
