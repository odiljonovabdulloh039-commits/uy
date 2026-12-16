// SK.UY Do'koni — Asosiy interaktiv mantiq

const STORAGE_CART = "otaUyCart_v1";
const STORAGE_FAVS = "otaUyFavs_v1";
const STORAGE_ORDERS = "otaUyOrders_v1";
const STORAGE_THEME = "otaUyTheme_v1";
const STORAGE_HUMAN_SESSION = "otaUyHumanSession_v1";

let humanVerifiedFallback = false;
let lastLikeActionAt = 0;
let pendingLikeHouseId = null;
let gateOpenedAt = 0;
let likesChannel = null;

try {
  if ("BroadcastChannel" in window) {
    likesChannel = new BroadcastChannel("ota_uy_likes_channel");
  }
} catch {
  likesChannel = null;
}

function readWindowNameStore() {
  try {
    if (window.name && window.name.startsWith("OTAUY_STORE:")) {
      return JSON.parse(window.name.slice("OTAUY_STORE:".length)) || {};
    }
  } catch {
    return {};
  }
  return {};
}

function writeWindowNameStore(key, val) {
  try {
    const store = readWindowNameStore();
    store[key] = val;
    window.name = "OTAUY_STORE:" + JSON.stringify(store);
  } catch {
    // ignore
  }
}

function readPersist(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) return JSON.parse(raw);
  } catch {
    // fallback below
  }
  const wn = readWindowNameStore();
  return wn[key] !== undefined ? wn[key] : fallback;
}

function writePersist(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore if blocked on file://
  }
  writeWindowNameStore(key, value);
}

function isHumanVerified() {
  if (humanVerifiedFallback) return true;
  try {
    if (sessionStorage.getItem(STORAGE_HUMAN_SESSION) === "1") return true;
  } catch {
    // fallback below
  }
  const wn = readWindowNameStore();
  return wn[STORAGE_HUMAN_SESSION] === "1";
}

function setHumanVerified() {
  humanVerifiedFallback = true;
  try {
    sessionStorage.setItem(STORAGE_HUMAN_SESSION, "1");
  } catch {
    // fallback below
  }
  writeWindowNameStore(STORAGE_HUMAN_SESSION, "1");
}

function generateHumanChallenge() {
  const useMath = Math.random() > 0.45;
  if (useMath) {
    const a = Math.floor(Math.random() * 7) + 2;
    const b = Math.floor(Math.random() * 6) + 1;
    const answer = a + b;
    const wrongs = new Set();
    while (wrongs.size < 3) {
      const candidate = answer + (Math.floor(Math.random() * 7) - 3);
      if (candidate > 0 && candidate !== answer) wrongs.add(candidate);
    }
    const options = [answer, ...wrongs].sort(() => Math.random() - 0.5);
    return {
      prompt: `Misolni yeching: <strong>${a} + ${b} = ?</strong>`,
      correct: String(answer),
      options: options.map(String)
    };
  }

  const icons = [
    { icon: "🏡", label: "UY" },
    { icon: "🚗", label: "MASHINA" },
    { icon: "🌳", label: "DARAXT" },
    { icon: "📱", label: "TELEFON" },
    { icon: "🔑", label: "KALIT" }
  ];
  const target = icons[Math.floor(Math.random() * 2) === 0 ? 0 : 4];
  const pool = [target, ...icons.filter((i) => i.icon !== target.icon).slice(0, 3)].sort(
    () => Math.random() - 0.5
  );
  return {
    prompt: `Faqat odamlar uchun: <strong>${target.label}</strong> belgisini tanlang`,
    correct: target.icon,
    options: pool.map((p) => p.icon)
  };
}

function openHumanGate(pendingHouseId = null, reasonMsg = "") {
  pendingLikeHouseId = pendingHouseId;
  let overlay = document.getElementById("human-gate-overlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "human-gate-overlay";
    overlay.className = "human-gate-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    document.body.appendChild(overlay);
  }

  const challenge = generateHumanChallenge();
  gateOpenedAt = Date.now();

  overlay.innerHTML = `
    <div class="human-gate-card">
      <div class="human-gate-badge">🛡️ Xavfsizlik tekshiruvi</div>
      <h2 style="font-size: 1.5rem; margin-bottom: 8px;">Siz odammisiz yoki botmisiz?</h2>
      <p style="font-size: 0.92rem; color: var(--text-muted);">
        ${reasonMsg || "Saytga kirish va uylarga layk bosish uchun odam ekanligingizni tasdiqlang."}
      </p>

      <!-- Bot tuzog'i (odamlar ko'rmaydi) -->
      <input id="hp-bot-trap" class="hp-field" type="text" tabindex="-1" autocomplete="off" value="">

      <div class="human-challenge-box">
        <div style="font-size: 0.98rem; color: var(--text-main);">${challenge.prompt}</div>
        <div class="human-options">
          ${challenge.options
            .map(
              (opt) => `
            <button type="button" class="human-option-btn" data-human-opt="${opt}">${opt}</button>
          `
            )
            .join("")}
        </div>
      </div>
      <div id="human-gate-error" class="human-error"></div>
    </div>
  `;

  document.body.classList.add("gate-locked");
  overlay.classList.add("open");

  overlay.querySelectorAll("[data-human-opt]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const errorEl = document.getElementById("human-gate-error");
      const trapVal = document.getElementById("hp-bot-trap").value;

      // 1. Haqiqiy foydalanuvchi bosishi (e.isTrusted) va honeypot tekshiruvi
      if (!e.isTrusted || trapVal !== "") {
        errorEl.textContent = "Bot harakati aniqlandi! Saytga kirish taqiqlandi.";
        return;
      }

      // 2. Juda tez avtomatik kliklarni rad etish (300ms dan kam)
      if (Date.now() - gateOpenedAt < 300) {
        errorEl.textContent = "Iltimos, shoshilmasdan qayta urinib ko'ring.";
        return;
      }

      const chosen = btn.getAttribute("data-human-opt");
      if (chosen !== challenge.correct) {
        errorEl.textContent = "Noto'g'ri javob! Qaytadan urinib ko'ring.";
        setTimeout(() => openHumanGate(pendingLikeHouseId, reasonMsg), 550);
        return;
      }

      setHumanVerified();
      overlay.classList.remove("open");
      document.body.classList.remove("gate-locked");
      showToast("Tasdiqlandi! Saytga xush kelibsiz.");

      if (pendingLikeHouseId !== null) {
        const idToLike = pendingLikeHouseId;
        pendingLikeHouseId = null;
        performTrustedLike(idToLike);
      }
    });
  });
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  if (isDark) {
    document.documentElement.setAttribute("data-theme", "dark");
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
  const btn = document.getElementById("theme-toggle-btn");
  if (btn) {
    btn.textContent = isDark ? "☀️" : "🌙";
    btn.title = isDark ? "Yorug' rejimga o'tish (Oq fon)" : "Tungi rejimga o'tish (Qora fon)";
    btn.setAttribute("aria-label", btn.title);
  }
}

function toggleTheme() {
  const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  const next = current === "dark" ? "light" : "dark";
  localStorage.setItem(STORAGE_THEME, next);
  applyTheme(next);
}

function getCart() {
  const data = readPersist(STORAGE_CART, []);
  return Array.isArray(data) ? data : [];
}

function saveCart(cart) {
  writePersist(STORAGE_CART, cart);
  updateBadges();
  renderCartDrawer();
}

function getFavs() {
  const data = readPersist(STORAGE_FAVS, []);
  return Array.isArray(data) ? data : [];
}

function saveFavs(favs) {
  writePersist(STORAGE_FAVS, favs);
  updateBadges();
}

function getOrders() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_ORDERS)) || [];
  } catch {
    return [];
  }
}

function saveOrder(order) {
  const orders = getOrders();
  orders.unshift(order);
  localStorage.setItem(STORAGE_ORDERS, JSON.stringify(orders));
}

function formatUsd(amount) {
  return "$" + Number(amount).toLocaleString("en-US");
}

function formatMonthly(priceUsd, months = 36, downPercent = 30) {
  const loan = priceUsd * (1 - downPercent / 100);
  const monthly = Math.round(loan / months);
  return formatUsd(monthly);
}

function getHouseById(id) {
  return HOUSES.find((h) => h.id === Number(id)) || HOUSES[0];
}

function getHouseDiscount(house) {
  return Number(house && house.discountPercent) || 0;
}

function getHouseFinalPrice(house) {
  const pct = getHouseDiscount(house);
  if (pct > 0) {
    return Math.round(house.priceUsd * (1 - pct / 100));
  }
  return house.priceUsd;
}

// Toast notification
function showToast(message) {
  let container = document.getElementById("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    container.className = "toast-container";
    document.body.appendChild(container);
  }
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.innerHTML = `<span>✓</span><span>${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(10px)";
    toast.style.transition = "all 0.25s ease";
    setTimeout(() => toast.remove(), 260);
  }, 2600);
}

// Add/Remove Cart
function addToCart(houseId, paymentPlan = "To'liq to'lov") {
  const house = getHouseById(houseId);
  const cart = getCart();
  const exists = cart.find((item) => item.id === house.id);
  if (exists) {
    exists.plan = paymentPlan;
    saveCart(cart);
    showToast(`"${house.title}" savatingizda yangilandi.`);
  } else {
    cart.push({ id: house.id, plan: paymentPlan, addedAt: Date.now() });
    saveCart(cart);
    showToast(`"${house.title}" xarid savatiga qo'shildi!`);
  }
}

function removeFromCart(houseId) {
  const cart = getCart().filter((item) => item.id !== Number(houseId));
  saveCart(cart);
  if (typeof window.onCartUpdated === "function") {
    window.onCartUpdated();
  }
}

function getHouseLikes(house) {
  const base = house.likes || 0;
  return base + (getFavs().includes(house.id) ? 1 : 0);
}

function syncHouseLikeUI(houseId) {
  const id = Number(houseId);
  const house = getHouseById(id);
  const isLiked = getFavs().includes(id);
  const totalLikes = getHouseLikes(house);

  document.querySelectorAll(`[data-like-btn="${id}"]`).forEach((btn) => {
    btn.classList.toggle("active", isLiked);
    const heart = btn.querySelector(".like-heart");
    const count = btn.querySelector(".like-count");
    if (heart) heart.textContent = isLiked ? "♥" : "♡";
    if (count) count.textContent = totalLikes;
  });

  const detailBtn = document.querySelector(`[data-detail-like="${id}"]`);
  if (detailBtn) {
    detailBtn.classList.toggle("active", isLiked);
    detailBtn.innerHTML = `${isLiked ? "♥" : "♡"} Layk (<span class="like-count">${totalLikes}</span>)`;
  }
}

function performTrustedLike(houseId) {
  const id = Number(houseId);
  let favs = getFavs();
  const house = getHouseById(id);

  if (favs.includes(id)) {
    favs = favs.filter((f) => f !== id);
    saveFavs(favs);
    syncHouseLikeUI(id);
    if (likesChannel) {
      try {
        likesChannel.postMessage({ type: "likes-updated" });
      } catch {
        // ignore
      }
    }
    showToast(`"${house.title}" uyidan layk olib tashlandi.`);
  } else {
    favs.push(id);
    saveFavs(favs);
    syncHouseLikeUI(id);
    if (likesChannel) {
      try {
        likesChannel.postMessage({ type: "likes-updated" });
      } catch {
        // ignore
      }
    }
    showToast(`"${house.title}" uyiga layk bosildi! (${getHouseLikes(house)})`);
  }
}

function toggleFav(houseId, event) {
  const id = Number(houseId);

  // Bot skriptlari (.click() orqali bosish) ni bloklash
  if (!event || event.isTrusted !== true) {
    openHumanGate(id, "Avtomatik bot harakati aniqlandi. Layk bosish uchun odam ekanligingizni tasdiqlang.");
    return;
  }

  // Juda tez ketma-ket bot spam bosishini cheklash
  const now = Date.now();
  if (now - lastLikeActionAt < 450) {
    showToast("Iltimos, bir oz sekinroq bosing.");
    return;
  }
  lastLikeActionAt = now;

  // Foydalanuvchi hali odam ekanligini tasdiqlamagan bo'lsa
  if (!isHumanVerified()) {
    openHumanGate(id, "Layk bosish faqat odamlar uchun! Qisqa tekshiruvdan o'ting.");
    return;
  }

  performTrustedLike(id);
}

function updateBadges() {
  const cartCount = getCart().length;
  const favCount = getFavs().length;
  const discountCount = HOUSES.filter((h) => getHouseDiscount(h) > 0).length;
  document.querySelectorAll("[data-cart-count]").forEach((el) => {
    el.textContent = cartCount;
  });
  document.querySelectorAll("[data-fav-count]").forEach((el) => {
    el.textContent = favCount;
  });
  document.querySelectorAll("[data-discount-count]").forEach((el) => {
    el.textContent = discountCount;
  });
}

// Cart Drawer UI
function ensureCartDrawer() {
  if (document.getElementById("cart-drawer")) return;
  const wrapper = document.createElement("div");
  wrapper.innerHTML = `
    <div id="drawer-backdrop" class="drawer-backdrop"></div>
    <aside id="cart-drawer" class="cart-drawer" aria-label="Xarid savati">
      <div class="drawer-header">
        <div>
          <h3 style="font-size: 1.25rem;">Xarid savati</h3>
          <span style="font-size: 0.84rem; color: var(--text-muted);">Tanlangan uylar ro'yxati</span>
        </div>
        <button id="close-drawer-btn" class="btn btn-ghost btn-icon" aria-label="Yopish">✕</button>
      </div>
      <div id="drawer-body" class="drawer-body"></div>
      <div id="drawer-footer" class="drawer-footer"></div>
    </aside>
  `;
  document.body.appendChild(wrapper);

  document.getElementById("drawer-backdrop").addEventListener("click", closeCartDrawer);
  document.getElementById("close-drawer-btn").addEventListener("click", closeCartDrawer);
}

function openCartDrawer() {
  ensureCartDrawer();
  renderCartDrawer();
  document.getElementById("drawer-backdrop").classList.add("open");
  document.getElementById("cart-drawer").classList.add("open");
}

function closeCartDrawer() {
  const backdrop = document.getElementById("drawer-backdrop");
  const drawer = document.getElementById("cart-drawer");
  if (backdrop) backdrop.classList.remove("open");
  if (drawer) drawer.classList.remove("open");
}

function renderCartDrawer() {
  const body = document.getElementById("drawer-body");
  const footer = document.getElementById("drawer-footer");
  if (!body || !footer) return;

  const cart = getCart();
  if (cart.length === 0) {
    body.innerHTML = `
      <div class="empty-state" style="padding: 40px 18px;">
        <div style="font-size: 2.2rem; margin-bottom: 10px;">🏡</div>
        <h4 style="margin-bottom: 6px;">Savatingiz hozircha bo'sh</h4>
        <p style="font-size: 0.9rem; color: var(--text-muted); margin-bottom: 18px;">
          Katalogdan o'zingizga yoqqan uyni tanlab savatga qo'shing.
        </p>
        <a href="uylar.html" class="btn btn-primary btn-sm">Uylarni ko'rish</a>
      </div>
    `;
    footer.innerHTML = "";
    return;
  }

  let total = 0;
  body.innerHTML = cart
    .map((item) => {
      const h = getHouseById(item.id);
      const finalPrice = getHouseFinalPrice(h);
      const disc = getHouseDiscount(h);
      total += finalPrice;
      return `
        <div style="display: grid; grid-template-columns: 86px 1fr auto; gap: 12px; align-items: center; padding: 12px; background: var(--bg-canvas); border-radius: var(--radius-sm); border: 1px solid var(--border);">
          <img src="${h.image}" alt="${h.title}" style="width: 86px; height: 64px; object-fit: cover; border-radius: 6px;">
          <div>
            <a href="uy-haqida.html?id=${h.id}" style="font-weight: 600; font-size: 0.94rem; display: block; margin-bottom: 2px;">${h.title}</a>
            <div style="font-size: 0.78rem; color: var(--text-muted);">${h.city} • ${item.plan}</div>
            <div style="display: flex; align-items: center; gap: 6px; margin-top: 4px;">
              <span style="font-weight: 700; color: var(--primary); font-size: 0.95rem;">${formatUsd(finalPrice)}</span>
              ${disc > 0 ? `<span class="price-old" style="font-size: 0.76rem;">${formatUsd(h.priceUsd)}</span>` : ""}
            </div>
          </div>
          <button onclick="removeFromCart(${h.id})" class="btn btn-ghost btn-sm" title="O'chirish" style="padding: 6px 10px;">✕</button>
        </div>
      `;
    })
    .join("");

  footer.innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;">
      <span style="color: var(--text-muted); font-weight: 500;">Jami qiymati:</span>
      <span style="font-size: 1.3rem; font-weight: 700; color: var(--primary);">${formatUsd(total)}</span>
    </div>
    <a href="xarid.html" class="btn btn-primary" style="width: 100%;">Xaridni rasmiylashtirish →</a>
  `;
}

// House Card Renderer
function renderHouseCard(house) {
  const favs = getFavs();
  const isFav = favs.includes(house.id);
  const disc = getHouseDiscount(house);
  const finalPrice = getHouseFinalPrice(house);
  const landSpec = house.landSotix > 0 ? `<span class="spec-item">🌳 ${house.landSotix} sotix</span>` : `<span class="spec-item">🏢 ${house.floors}-qavat</span>`;

  return `
    <article class="house-card">
      <div class="house-media">
        <a href="uy-haqida.html?id=${house.id}">
          <img src="${house.image}" alt="${house.title}" loading="lazy">
        </a>
        <div class="house-badges">
          <span class="badge badge-primary">${house.category}</span>
          ${disc > 0 ? `<span class="badge badge-discount">-${disc}% Chegirma</span>` : house.badge ? `<span class="badge badge-accent">${house.badge}</span>` : ""}
        </div>
        <button class="fav-btn ${isFav ? "active" : ""}" data-like-btn="${house.id}" aria-label="Layk bosish" title="Layk bosish / o'chirish">
          <span class="like-heart">${isFav ? "♥" : "♡"}</span>
          <span class="like-count">${getHouseLikes(house)}</span>
        </button>
      </div>
      <div class="house-body">
        <div class="house-location">📍 ${house.city}, ${house.district}</div>
        <h3 class="house-title">
          <a href="uy-haqida.html?id=${house.id}">${house.title}</a>
        </h3>
        <div class="house-specs">
          <span class="spec-item">📐 ${house.areaSqm} m²</span>
          <span class="spec-item">🛏 ${house.rooms} xona</span>
          ${landSpec}
        </div>
        <div class="house-footer">
          <div class="price-block">
            ${disc > 0 ? `<span class="price-old">${formatUsd(house.priceUsd)}</span>` : ""}
            <span class="house-price">${formatUsd(finalPrice)}</span>
            <span class="house-subprice">Oyiga ${formatMonthly(finalPrice)} dan</span>
          </div>
          <div class="card-actions">
            <a href="uy-haqida.html?id=${house.id}" class="btn btn-outline btn-sm">Batafsil</a>
            <button onclick="addToCart(${house.id})" class="btn btn-primary btn-sm">Sotib olish</button>
          </div>
        </div>
      </div>
    </article>
  `;
}

// Header & Mobile Menu setup
function initGlobalUI() {
  applyTheme(localStorage.getItem(STORAGE_THEME) || "light");
  const themeBtn = document.getElementById("theme-toggle-btn");
  if (themeBtn) {
    themeBtn.addEventListener("click", toggleTheme);
  }

  if (!isHumanVerified()) {
    openHumanGate();
  }

  // Barcha layk tugmalari uchun isTrusted event delegatsiyasi
  document.addEventListener("click", (e) => {
    const cardLikeBtn = e.target.closest("[data-like-btn]");
    if (cardLikeBtn) {
      toggleFav(cardLikeBtn.getAttribute("data-like-btn"), e);
      return;
    }
    const detailLikeBtn = e.target.closest("[data-detail-like]");
    if (detailLikeBtn) {
      toggleFav(detailLikeBtn.getAttribute("data-detail-like"), e);
    }
  });

  // Boshqa tablarda layk o'zgarsa darhol sinxronlash
  if (likesChannel) {
    likesChannel.addEventListener("message", () => {
      HOUSES.forEach((h) => syncHouseLikeUI(h.id));
      updateBadges();
    });
  }
  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_FAVS) {
      HOUSES.forEach((h) => syncHouseLikeUI(h.id));
      updateBadges();
    }
  });

  ensureCartDrawer();
  updateBadges();

  document.querySelectorAll("[data-open-cart]").forEach((btn) => {
    btn.addEventListener("click", openCartDrawer);
  });

  const menuBtn = document.getElementById("mobile-menu-btn");
  const navLinks = document.getElementById("nav-links");
  if (menuBtn && navLinks) {
    menuBtn.addEventListener("click", () => {
      navLinks.classList.toggle("open");
    });
  }
}

// 1. Home Page Logic
function initHomePage() {
  const featuredContainer = document.getElementById("featured-houses-grid");
  if (featuredContainer) {
    const featured = HOUSES.filter((h) => h.featured).slice(0, 6);
    featuredContainer.innerHTML = featured.map(renderHouseCard).join("");
  }

  const quickForm = document.getElementById("quick-search-form");
  if (quickForm) {
    quickForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const params = new URLSearchParams();
      const q = document.getElementById("qs-query").value.trim();
      const cat = document.getElementById("qs-category").value;
      const city = document.getElementById("qs-city").value;
      const maxPrice = document.getElementById("qs-price").value;
      if (q) params.set("q", q);
      if (cat !== "all") params.set("category", cat);
      if (city !== "all") params.set("city", city);
      if (maxPrice !== "all") params.set("maxPrice", maxPrice);
      window.location.href = `uylar.html?${params.toString()}`;
    });
  }
}

// 2. Catalog Page Logic
function initCatalogPage() {
  const grid = document.getElementById("catalog-grid");
  if (!grid) return;

  const urlParams = new URLSearchParams(window.location.search);
  const state = {
    query: urlParams.get("q") || "",
    category: urlParams.get("category") || "all",
    city: urlParams.get("city") || "all",
    rooms: "all",
    maxPrice: Number(urlParams.get("maxPrice")) || 500000,
    onlyFavs: false,
    onlyDiscount: false,
    sort: "recommended"
  };

  const searchInput = document.getElementById("cat-search");
  const citySelect = document.getElementById("cat-city");
  const priceRange = document.getElementById("cat-price");
  const priceLabel = document.getElementById("cat-price-val");
  const sortSelect = document.getElementById("cat-sort");
  const favToggle = document.getElementById("cat-fav-only");
  const discountToggle = document.getElementById("cat-discount-only");
  const countEl = document.getElementById("catalog-count");
  const resetBtn = document.getElementById("cat-reset");

  if (searchInput) searchInput.value = state.query;
  if (citySelect) citySelect.value = state.city;
  if (priceRange) {
    priceRange.value = state.maxPrice;
    priceLabel.textContent = state.maxPrice >= 500000 ? "Barchasi" : formatUsd(state.maxPrice) + " gacha";
  }

  function syncActiveChips(attr, value) {
    document.querySelectorAll(`[${attr}]`).forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute(attr) === String(value));
    });
  }

  function applyFilters() {
    const favs = getFavs();
    let list = HOUSES.filter((h) => {
      if (state.category !== "all" && h.category !== state.category) return false;
      if (state.city !== "all" && h.city !== state.city) return false;
      if (state.rooms !== "all" && h.rooms < Number(state.rooms)) return false;
      if (getHouseFinalPrice(h) > state.maxPrice) return false;
      if (state.onlyFavs && !favs.includes(h.id)) return false;
      if (state.onlyDiscount && getHouseDiscount(h) <= 0) return false;
      if (state.query) {
        const hay = `${h.title} ${h.city} ${h.district} ${h.category}`.toLowerCase();
        if (!hay.includes(state.query.toLowerCase())) return false;
      }
      return true;
    });

    if (state.sort === "price-asc") list.sort((a, b) => getHouseFinalPrice(a) - getHouseFinalPrice(b));
    else if (state.sort === "price-desc") list.sort((a, b) => getHouseFinalPrice(b) - getHouseFinalPrice(a));
    else if (state.sort === "area-desc") list.sort((a, b) => b.areaSqm - a.areaSqm);

    countEl.textContent = `${list.length} ta uy topildi`;

    if (list.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1;">
          <div style="font-size: 2.5rem; margin-bottom: 10px;">🔍</div>
          <h3 style="margin-bottom: 8px;">Mos keladigan uy topilmadi</h3>
          <p style="color: var(--text-muted); margin-bottom: 18px;">Filtrlarni yumshatib ko'ring yoki barcha uylarni ko'rsating.</p>
          <button id="empty-reset-btn" class="btn btn-primary">Barcha uylarni ko'rsatish</button>
        </div>
      `;
      document.getElementById("empty-reset-btn").addEventListener("click", resetFilters);
    } else {
      grid.innerHTML = list.map(renderHouseCard).join("");
    }
  }

  function resetFilters() {
    state.query = "";
    state.category = "all";
    state.city = "all";
    state.rooms = "all";
    state.maxPrice = 500000;
    state.onlyFavs = false;
    state.onlyDiscount = false;
    state.sort = "recommended";
    if (searchInput) searchInput.value = "";
    if (citySelect) citySelect.value = "all";
    if (priceRange) {
      priceRange.value = 500000;
      priceLabel.textContent = "Barchasi";
    }
    if (sortSelect) sortSelect.value = "recommended";
    if (favToggle) favToggle.checked = false;
    if (discountToggle) discountToggle.checked = false;
    syncActiveChips("data-cat-chip", "all");
    syncActiveChips("data-room-chip", "all");
    applyFilters();
  }

  document.querySelectorAll("[data-cat-chip]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.category = btn.getAttribute("data-cat-chip");
      syncActiveChips("data-cat-chip", state.category);
      applyFilters();
    });
  });

  document.querySelectorAll("[data-room-chip]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.rooms = btn.getAttribute("data-room-chip");
      syncActiveChips("data-room-chip", state.rooms);
      applyFilters();
    });
  });

  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      state.query = e.target.value.trim();
      applyFilters();
    });
  }

  if (citySelect) {
    citySelect.addEventListener("change", (e) => {
      state.city = e.target.value;
      applyFilters();
    });
  }

  if (priceRange) {
    priceRange.addEventListener("input", (e) => {
      state.maxPrice = Number(e.target.value);
      priceLabel.textContent = state.maxPrice >= 500000 ? "Barchasi" : formatUsd(state.maxPrice) + " gacha";
      applyFilters();
    });
  }

  if (sortSelect) {
    sortSelect.addEventListener("change", (e) => {
      state.sort = e.target.value;
      applyFilters();
    });
  }

  if (favToggle) {
    favToggle.addEventListener("change", (e) => {
      state.onlyFavs = e.target.checked;
      applyFilters();
    });
  }

  if (discountToggle) {
    discountToggle.addEventListener("change", (e) => {
      state.onlyDiscount = e.target.checked;
      applyFilters();
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener("click", resetFilters);
  }

  syncActiveChips("data-cat-chip", state.category);
  syncActiveChips("data-room-chip", state.rooms);
  applyFilters();
}

// 3. House Detail Page Logic
function initDetailPage() {
  const container = document.getElementById("house-detail-root");
  if (!container) return;

  const params = new URLSearchParams(window.location.search);
  const house = getHouseById(params.get("id") || 1);
  document.title = `${house.title} — SK.UY Do'koni`;

  const breadcrumbName = document.getElementById("breadcrumb-title");
  if (breadcrumbName) breadcrumbName.textContent = house.title;

  const isFav = getFavs().includes(house.id);
  const disc = getHouseDiscount(house);
  const finalPrice = getHouseFinalPrice(house);
  const savedAmount = house.priceUsd - finalPrice;

  container.innerHTML = `
    <div>
      <div class="gallery-main">
        <img id="main-gallery-img" src="${house.gallery[0]}" alt="${house.title}">
      </div>
      <div class="gallery-thumbs">
        ${house.gallery
          .map(
            (img, idx) => `
          <button class="thumb-btn ${idx === 0 ? "active" : ""}" data-thumb-src="${img}">
            <img src="${img}" alt="${house.title} rasm ${idx + 1}">
          </button>
        `
          )
          .join("")}
      </div>

      <div class="detail-card" style="margin-top: 28px;">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap;">
          <div>
            <div style="display: flex; gap: 8px; margin-bottom: 10px;">
              <span class="badge badge-primary">${house.category}</span>
              <span class="badge badge-accent">${house.status}</span>
            </div>
            <h1 style="font-size: clamp(1.75rem, 3vw, 2.35rem); margin-bottom: 6px;">${house.title}</h1>
            <p style="color: var(--text-muted);">📍 ${house.city}, ${house.district}</p>
          </div>
          <button class="btn btn-outline btn-sm detail-like-btn ${isFav ? "active" : ""}" id="detail-fav-btn" data-detail-like="${house.id}">
            ${isFav ? "♥" : "♡"} Layk (<span class="like-count">${getHouseLikes(house)}</span>)
          </button>
        </div>

        <div class="specs-table">
          <div class="spec-box">
            <div class="spec-box-label">Umumiy maydon</div>
            <div class="spec-box-value">${house.areaSqm} m²</div>
          </div>
          <div class="spec-box">
            <div class="spec-box-label">Yer maydoni</div>
            <div class="spec-box-value">${house.landSotix > 0 ? house.landSotix + " sotix" : "Ko'p qavatli"}</div>
          </div>
          <div class="spec-box">
            <div class="spec-box-label">Xonalar soni</div>
            <div class="spec-box-value">${house.rooms} xona (${house.bedrooms} yotoqxona)</div>
          </div>
          <div class="spec-box">
            <div class="spec-box-label">Qavatlar</div>
            <div class="spec-box-value">${house.floors} qavat</div>
          </div>
          <div class="spec-box">
            <div class="spec-box-label">Qurilish materiali</div>
            <div class="spec-box-value" style="font-size: 0.92rem;">${house.material}</div>
          </div>
          <div class="spec-box">
            <div class="spec-box-label">Isitish tizimi</div>
            <div class="spec-box-value" style="font-size: 0.92rem;">${house.heating}</div>
          </div>
        </div>

        <h3 style="font-size: 1.3rem; margin-bottom: 10px;">Xonadon haqida</h3>
        <p style="color: var(--text-muted); line-height: 1.75; margin-bottom: 24px;">${house.description}</p>

        <h3 style="font-size: 1.3rem;">Asosiy qulayliklar</h3>
        <ul class="features-list">
          ${house.features.map((f) => `<li>${f}</li>`).join("")}
        </ul>
      </div>
    </div>

    <div class="detail-sticky">
      <div class="detail-card">
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
          <div style="font-size: 0.82rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.06em; font-weight: 700;">Uy narxi</div>
          ${disc > 0 ? `<span class="discount-pill">-${disc}% Chegirma</span>` : ""}
        </div>
        ${disc > 0 ? `<div class="price-old" style="font-size: 1rem; margin-top: 6px;">${formatUsd(house.priceUsd)}</div>` : ""}
        <div style="font-family: var(--font-display); font-size: 2.2rem; font-weight: 700; color: var(--primary); margin: 4px 0;">
          ${formatUsd(finalPrice)}
        </div>
        ${disc > 0 ? `<p style="font-size: 0.86rem; color: #C93B3B; font-weight: 600; margin-bottom: 6px;">Chegirma bilan ${formatUsd(savedAmount)} tejaysiz!</p>` : ""}
        <p style="font-size: 0.86rem; color: var(--text-muted); margin-bottom: 18px;">
          To'liq to'lovda qo'shimcha 3% chegirma (${formatUsd(Math.round(finalPrice * 0.97))})
        </p>

        <div class="calc-box">
          <div style="font-weight: 700; font-size: 0.95rem; margin-bottom: 12px;">Bo'lib to'lash kalkulyatori (0% foizsiz)</div>
          <div style="display: flex; justify-content: space-between; font-size: 0.84rem; color: var(--text-muted);">
            <span>Boshlang'ich to'lov:</span>
            <strong id="calc-down-pct" style="color: var(--text-main);">30% (${formatUsd(Math.round(finalPrice * 0.3))})</strong>
          </div>
          <input type="range" id="calc-down-range" class="range-input" min="20" max="70" step="5" value="30">

          <div style="display: flex; justify-content: space-between; font-size: 0.84rem; color: var(--text-muted); margin-top: 10px;">
            <span>To'lov muddati:</span>
            <strong id="calc-months-lbl" style="color: var(--text-main);">36 oy</strong>
          </div>
          <input type="range" id="calc-months-range" class="range-input" min="12" max="60" step="6" value="36">

          <div class="calc-result">
            <span style="font-size: 0.85rem; color: var(--text-muted);">Oylik to'lov:</span>
            <strong id="calc-monthly-val" style="font-size: 1.25rem; color: var(--primary);">${formatMonthly(finalPrice, 36, 30)} / oy</strong>
          </div>
        </div>

        <div style="display: flex; flex-direction: column; gap: 10px; margin-top: 20px;">
          <button id="buy-now-btn" class="btn btn-primary" style="width: 100%;">Hoziroq sotib olish</button>
          <button id="add-cart-detail-btn" class="btn btn-accent" style="width: 100%;">Savatga qo'shish</button>
          <button id="schedule-visit-btn" class="btn btn-outline" style="width: 100%;">Ko'rikka yozilish (Bepul)</button>
        </div>
      </div>

      <div class="detail-card" style="background: var(--bg-surface);">
        <div style="font-weight: 700; margin-bottom: 6px;">Shaxsiy maslahatchi</div>
        <p style="font-size: 0.88rem; color: var(--text-muted); margin-bottom: 12px;">
          Hujjatlar, kadastr va bo'lib to'lash shartlari bo'yicha bepul ma'lumot oling.
        </p>
        <div style="font-weight: 700; color: var(--primary); font-size: 1.05rem;">📞 +998 (71) 200-45-45</div>
      </div>
    </div>
  `;

  // Gallery switch
  document.querySelectorAll("[data-thumb-src]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("main-gallery-img").src = btn.getAttribute("data-thumb-src");
      document.querySelectorAll("[data-thumb-src]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
    });
  });

  // Like / Favorite button handled by trusted document click delegation

  // Calculator
  const downRange = document.getElementById("calc-down-range");
  const monthsRange = document.getElementById("calc-months-range");
  const downPctLbl = document.getElementById("calc-down-pct");
  const monthsLbl = document.getElementById("calc-months-lbl");
  const monthlyVal = document.getElementById("calc-monthly-val");

  function updateCalc() {
    const pct = Number(downRange.value);
    const months = Number(monthsRange.value);
    const downAmount = Math.round((finalPrice * pct) / 100);
    downPctLbl.textContent = `${pct}% (${formatUsd(downAmount)})`;
    monthsLbl.textContent = `${months} oy`;
    monthlyVal.textContent = `${formatMonthly(finalPrice, months, pct)} / oy`;
  }

  downRange.addEventListener("input", updateCalc);
  monthsRange.addEventListener("input", updateCalc);

  document.getElementById("add-cart-detail-btn").addEventListener("click", () => {
    addToCart(house.id, `Bo'lib to'lash (${monthsRange.value} oy)`);
  });

  document.getElementById("buy-now-btn").addEventListener("click", () => {
    addToCart(house.id, `Bo'lib to'lash (${monthsRange.value} oy)`);
    window.location.href = "xarid.html";
  });

  // Visit modal
  const visitModal = document.getElementById("visit-modal");
  const visitBtn = document.getElementById("schedule-visit-btn");
  const closeModal = document.getElementById("close-visit-modal");
  const visitForm = document.getElementById("visit-form");
  if (visitModal && visitBtn) {
    visitBtn.addEventListener("click", () => visitModal.classList.add("open"));
    closeModal.addEventListener("click", () => visitModal.classList.remove("open"));
    visitModal.addEventListener("click", (e) => {
      if (e.target === visitModal) visitModal.classList.remove("open");
    });
    visitForm.addEventListener("submit", (e) => {
      e.preventDefault();
      visitModal.classList.remove("open");
      visitForm.reset();
      showToast("Ko'rikka arizangiz qabul qilindi! Tez orada bog'lanamiz.");
    });
  }

  // Similar houses
  const similarGrid = document.getElementById("similar-houses-grid");
  if (similarGrid) {
    const similar = HOUSES.filter((h) => h.id !== house.id).slice(0, 3);
    similarGrid.innerHTML = similar.map(renderHouseCard).join("");
  }
}

// 4. Checkout & About Page Logic
function initCheckoutPage() {
  const cartContainer = document.getElementById("checkout-cart-list");
  if (!cartContainer) return;

  let selectedMethod = "full"; // full | installment | mortgage

  function renderCheckout() {
    const cart = getCart();
    const summaryEl = document.getElementById("checkout-summary-body");
    const submitBtn = document.getElementById("checkout-submit-btn");

    if (cart.length === 0) {
      cartContainer.innerHTML = `
        <div class="empty-state">
          <div style="font-size: 2.5rem; margin-bottom: 10px;">🏠</div>
          <h3 style="margin-bottom: 8px;">Xarid savatingiz bo'sh</h3>
          <p style="color: var(--text-muted); margin-bottom: 20px;">
            Sotib olish uchun katalogdan uy tanlang yoki quyidagi ommabop uyni qo'shing.
          </p>
          <div style="display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;">
            <a href="uylar.html" class="btn btn-primary">Katalogga o'tish</a>
            <button onclick="addToCart(1); window.onCartUpdated();" class="btn btn-outline">+ Mirzo Ulug'bek Villani qo'shish</button>
          </div>
        </div>
      `;
      summaryEl.innerHTML = `<p style="color: var(--text-muted);">Hozircha uy tanlanmagan.</p>`;
      submitBtn.disabled = true;
      submitBtn.style.opacity = "0.5";
      return;
    }

    submitBtn.disabled = false;
    submitBtn.style.opacity = "1";

    let subtotal = 0;
    let totalSaved = 0;
    cartContainer.innerHTML = cart
      .map((item) => {
        const h = getHouseById(item.id);
        const finalPrice = getHouseFinalPrice(h);
        const disc = getHouseDiscount(h);
        subtotal += finalPrice;
        totalSaved += h.priceUsd - finalPrice;
        return `
          <div class="cart-item-row">
            <img class="cart-item-img" src="${h.image}" alt="${h.title}">
            <div>
              <a href="uy-haqida.html?id=${h.id}" style="font-weight: 700; font-size: 1.05rem;">${h.title}</a>
              <div style="font-size: 0.85rem; color: var(--text-muted); margin: 3px 0;">📍 ${h.city}, ${h.district}</div>
              <div style="font-size: 0.82rem; color: var(--accent-hover); font-weight: 600;">${h.areaSqm} m² • ${h.rooms} xona ${disc > 0 ? `• -${disc}% chegirma` : ""}</div>
            </div>
            <div style="text-align: right;">
              ${disc > 0 ? `<div class="price-old">${formatUsd(h.priceUsd)}</div>` : ""}
              <div style="font-weight: 700; font-size: 1.15rem; color: var(--primary); margin-bottom: 8px;">${formatUsd(finalPrice)}</div>
              <button type="button" onclick="removeFromCart(${h.id})" class="btn btn-ghost btn-sm">O'chirish</button>
            </div>
          </div>
        `;
      })
      .join("");

    const discount = selectedMethod === "full" ? Math.round(subtotal * 0.03) : 0;
    const total = subtotal - discount;

    let planNote = "100% bir martalik to'lov";
    if (selectedMethod === "installment") {
      planNote = `30% boshlang'ich (${formatUsd(Math.round(total * 0.3))}) + 24 oy ${formatUsd(Math.round((total * 0.7) / 24))}/oy`;
    } else if (selectedMethod === "mortgage") {
      planNote = `15% boshlang'ich (${formatUsd(Math.round(total * 0.15))}) + 15 yillik bank ipotekasi`;
    }

    summaryEl.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 10px; font-size: 0.95rem;">
        <div style="display: flex; justify-content: space-between;">
          <span style="color: var(--text-muted);">Tanlangan uylar (${cart.length} ta):</span>
          <strong>${formatUsd(subtotal)}</strong>
        </div>
        ${totalSaved > 0 ? `<div style="display: flex; justify-content: space-between;"><span style="color: var(--text-muted);">Uy aksiyasi chegirmasi:</span><strong style="color: #C93B3B;">-${formatUsd(totalSaved)}</strong></div>` : ""}
        <div style="display: flex; justify-content: space-between;">
          <span style="color: var(--text-muted);">To'liq to'lov chegirmasi (3%):</span>
          <strong style="color: ${discount > 0 ? "var(--primary)" : "var(--text-muted)"};">${discount > 0 ? "-" + formatUsd(discount) : "$0"}</strong>
        </div>
        <div style="display: flex; justify-content: space-between;">
          <span style="color: var(--text-muted);">Kadastr va notarius xizmati:</span>
          <strong style="color: var(--primary);">Bepul</strong>
        </div>
        <div style="border-top: 1px solid var(--border); padding-top: 12px; margin-top: 4px; display: flex; justify-content: space-between; align-items: center;">
          <span style="font-weight: 700;">Umumiy summa:</span>
          <span style="font-family: var(--font-display); font-size: 1.55rem; font-weight: 700; color: var(--primary);">${formatUsd(total)}</span>
        </div>
        <div style="background: var(--bg-surface); padding: 10px 12px; border-radius: 8px; font-size: 0.84rem; color: var(--text-muted);">
          <strong>To'lov rejasi:</strong> ${planNote}
        </div>
      </div>
    `;
  }

  window.onCartUpdated = renderCheckout;

  document.querySelectorAll("[data-pay-method]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedMethod = btn.getAttribute("data-pay-method");
      document.querySelectorAll("[data-pay-method]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      renderCheckout();
    });
  });

  const checkoutForm = document.getElementById("checkout-form");
  const checkoutSection = document.getElementById("checkout-active-view");
  const receiptSection = document.getElementById("checkout-receipt-view");

  checkoutForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const cart = getCart();
    if (cart.length === 0) return;

    const fullName = document.getElementById("buyer-name").value.trim();
    const phone = document.getElementById("buyer-phone").value.trim();
    const city = document.getElementById("buyer-city").value;
    const note = document.getElementById("buyer-note").value.trim();

    const housesBought = cart.map((item) => getHouseById(item.id));
    const subtotal = housesBought.reduce((sum, h) => sum + getHouseFinalPrice(h), 0);
    const discount = selectedMethod === "full" ? Math.round(subtotal * 0.03) : 0;
    const total = subtotal - discount;

    const methodLabels = {
      full: "To'liq to'lov (3% chegirma)",
      installment: "Bo'lib to'lash (24 oy, 0%)",
      mortgage: "Bank ipotekasi (15 yil)"
    };

    const orderId = "SK-" + Math.floor(100000 + Math.random() * 900000);
    const order = {
      orderId,
      fullName,
      phone,
      city,
      note,
      method: methodLabels[selectedMethod],
      houses: housesBought.map((h) => h.title),
      total,
      date: new Date().toLocaleDateString("uz-UZ")
    };

    saveOrder(order);
    saveCart([]);

    checkoutSection.style.display = "none";
    receiptSection.style.display = "block";
    document.getElementById("receipt-details").innerHTML = `
      <div class="receipt-line"><span>Buyurtma raqami:</span><strong>#${order.orderId}</strong></div>
      <div class="receipt-line"><span>Xaridor:</span><strong>${order.fullName}</strong></div>
      <div class="receipt-line"><span>Telefon:</span><strong>${order.phone}</strong></div>
      <div class="receipt-line"><span>Hudud:</span><strong>${order.city}</strong></div>
      <div class="receipt-line"><span>Tanlangan uylar:</span><strong>${order.houses.join(", ")}</strong></div>
      <div class="receipt-line"><span>To'lov usuli:</span><strong>${order.method}</strong></div>
      <div class="receipt-line" style="border-top: 1px solid var(--border); padding-top: 10px; margin-top: 4px;">
        <span>Jami shartnoma summasi:</span>
        <strong style="color: var(--primary); font-size: 1.1rem;">${formatUsd(order.total)}</strong>
      </div>
    `;
    window.scrollTo({ top: 0, behavior: "smooth" });
    showToast("Buyurtmangiz muvaffaqiyatli rasmiylashtirildi!");
  });

  // FAQ Accordion
  document.querySelectorAll(".faq-question").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = btn.closest(".faq-item");
      item.classList.toggle("open");
    });
  });

  renderCheckout();
}

document.addEventListener("DOMContentLoaded", () => {
  initGlobalUI();
  initHomePage();
  initCatalogPage();
  initDetailPage();
  initCheckoutPage();
});
