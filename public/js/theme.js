import { $, api, closeModal, escapeHtml, getActiveCompany, isAdminUser, isGroupContext, loadCompaniesAndSettings, state, toast } from "./core.js";
import { t } from "./i18n.js";

const THEME_CACHE_KEY = "yourdms_company_themes_v2";

export const LAYOUT_PRESETS = [
  {
    id: "bento",
    name: "Bento Executive",
    desc: "Bố cục chuẩn duy nhất: Sidebar thu gọn, Topbar logo/lệnh nhanh, Dashboard Bento & Card Grid"
  }
];

export const COMPANY_LOGO_PRESETS = [
  {
    id: "coffee",
    name: "Cà phê / F&B",
    url: "data:image/svg+xml;utf8," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='#4f46e5'/><stop offset='100%' stop-color='#7c3aed'/></linearGradient></defs><rect width='64' height='64' rx='16' fill='url(#g)'/><path d='M20 26h20v12a10 10 0 0 1-20 0V26Zm20 2h4a4 4 0 0 1 0 8h-4' fill='none' stroke='#fff' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'/><path d='M26 16c0 3 2 4 2 6m6-6c0 3 2 4 2 6' fill='none' stroke='#fde68a' stroke-width='2.8' stroke-linecap='round'/></svg>")
  },
  {
    id: "beverage",
    name: "Đồ uống / RTD",
    url: "data:image/svg+xml;utf8," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='#0d9488'/><stop offset='100%' stop-color='#0284c7'/></linearGradient></defs><rect width='64' height='64' rx='16' fill='url(#g)'/><path d='M24 18h16l-2 28H26l-2-28Zm-3 8h22' fill='none' stroke='#fff' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'/><circle cx='32' cy='36' r='3.5' fill='#99f6e4'/></svg>")
  },
  {
    id: "hexagon",
    name: "SaaS / Tech",
    url: "data:image/svg+xml;utf8," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='#059669'/><stop offset='100%' stop-color='#10b981'/></linearGradient></defs><rect width='64' height='64' rx='16' fill='url(#g)'/><polygon points='32 14 48 23 48 41 32 50 16 41 16 23' fill='none' stroke='#fff' stroke-width='3.5' stroke-linejoin='round'/><circle cx='32' cy='32' r='5' fill='#fff'/></svg>")
  },
  {
    id: "retail",
    name: "Bán lẻ / Chuỗi",
    url: "data:image/svg+xml;utf8," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='#d97706'/><stop offset='100%' stop-color='#ea580c'/></linearGradient></defs><rect width='64' height='64' rx='16' fill='url(#g)'/><path d='M16 24l4-8h24l4 8v22a2 2 0 0 1-2 2H18a2 2 0 0 1-2-2V24Zm0 0h32m-22 8a6 6 0 0 0 12 0' fill='none' stroke='#fff' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'/></svg>")
  },
  {
    id: "logistics",
    name: "Phân phối / Kho",
    url: "data:image/svg+xml;utf8," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='#0284c7'/><stop offset='100%' stop-color='#2563eb'/></linearGradient></defs><rect width='64' height='64' rx='16' fill='url(#g)'/><path d='M16 24l16-9 16 9v16l-16 9-16-9V24Zm0 0l16 9 16-9M32 33v16' fill='none' stroke='#fff' stroke-width='3.2' stroke-linejoin='round'/></svg>")
  },
  {
    id: "crown",
    name: "Thương hiệu cao cấp",
    url: "data:image/svg+xml;utf8," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='#e11d48'/><stop offset='100%' stop-color='#be123c'/></linearGradient></defs><rect width='64' height='64' rx='16' fill='url(#g)'/><path d='M15 42l3-18 14 9 14-9 3 18H15Zm0 5h34' fill='none' stroke='#fff' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'/></svg>")
  }
];

export const THEME_PRESETS = [
  { id: "indigo", name: "Indigo Executive", desc: "Chuyên nghiệp, sắc nét", accent: "#4f46e5", accentDark: "#4338ca", chartAlt: "#10b981" },
  { id: "teal", name: "Teal Ocean", desc: "Tươi mới, hiện đại", accent: "#0d9488", accentDark: "#0f766e", chartAlt: "#3b82f6" },
  { id: "emerald", name: "Emerald Growth", desc: "Năng động, tăng trưởng", accent: "#059669", accentDark: "#047857", chartAlt: "#6366f1" },
  { id: "ocean", name: "Cobalt Sky", desc: "Tin cậy, chuẩn ERP", accent: "#0284c7", accentDark: "#0369a1", chartAlt: "#14b8a6" },
  { id: "violet", name: "Royal Violet", desc: "Sáng tạo, nổi bật", accent: "#7c3aed", accentDark: "#6d28d9", chartAlt: "#06b6d4" },
  { id: "amber", name: "Amber Commerce", desc: "Ấm áp, thương mại", accent: "#d97706", accentDark: "#b45309", chartAlt: "#0ea5e9" },
  { id: "rose", name: "Crimson Retail", desc: "Mạnh mẽ, bán lẻ", accent: "#e11d48", accentDark: "#be123c", chartAlt: "#0d9488" },
  { id: "slate", name: "Graphite Pro", desc: "Tối giản, trung tính", accent: "#334155", accentDark: "#1e293b", chartAlt: "#0ea5e9" }
];

export const THEME_MODES = [
  { id: "light", label: "Sáng (light)", icon: "☀" },
  { id: "dark", label: "Tối (dark)", icon: "☾" },
  { id: "system", label: "Hệ thống", icon: "◐" }
];

const DEFAULT_THEME = {
  layoutPreset: "bento",
  themePreset: "indigo",
  themeMode: "light",
  brandAccentColor: ""
};

function readThemeCache() {
  try {
    return JSON.parse(localStorage.getItem(THEME_CACHE_KEY) || "{}");
  } catch {
    return {};
  }
}

function writeThemeCache(scopeKey, theme) {
  if (!scopeKey) return;
  try {
    const cache = readThemeCache();
    cache[String(scopeKey)] = theme;
    localStorage.setItem(THEME_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // bỏ qua lỗi giới hạn bộ nhớ trình duyệt
  }
}

export function getLayoutPreset(layoutId) {
  return LAYOUT_PRESETS.find((l) => l.id === String(layoutId || "").toLowerCase()) || LAYOUT_PRESETS[0];
}

export function getThemePreset(presetId) {
  return THEME_PRESETS.find((p) => p.id === String(presetId || "").toLowerCase()) || THEME_PRESETS[0];
}

export function normalizeThemeConfig(source) {
  const layout = getLayoutPreset(source?.layoutPreset);
  const preset = getThemePreset(source?.themePreset);
  const rawMode = String(source?.themeMode || "light").toLowerCase();
  const themeMode = THEME_MODES.some((m) => m.id === rawMode) ? rawMode : "light";
  const rawHex = String(source?.brandAccentColor || "").trim();
  const brandAccentColor = /^#[0-9a-fA-F]{6}$/.test(rawHex) ? rawHex.toLowerCase() : "";
  return { layoutPreset: layout.id, themePreset: preset.id, themeMode, brandAccentColor };
}

function parseHexRgb(hex) {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

function darkenHex(hex, factor = 0.16) {
  const [r, g, b] = parseHexRgb(hex);
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v * (1 - factor))));
  return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export function resolveEffectiveMode(mode) {
  if (mode === "system") {
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return mode === "dark" ? "dark" : "light";
}

function companyInitials(entity) {
  const raw = String(entity?.code || entity?.name || "DM").trim();
  const words = raw.split(/[\s_-]+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return raw.slice(0, 2).toUpperCase();
}

export function isSafeLogoUrl(url) {
  const val = String(url || "").trim();
  if (!val) return false;
  return /^(https?:\/\/|\/|data:image\/)/i.test(val) && !/<script/i.test(val);
}

export function renderCompanyLogoBox(entity, size = "md", extraClass = "", isGroup = false) {
  const logoUrl = entity?.logoUrl || entity?.companyLogoUrl || "";
  const title = entity?.name || entity?.companyName || "Công ty";
  const sizeClass = `company-logo-${size}`;
  if (isGroup && !isSafeLogoUrl(logoUrl)) {
    return `<div class="company-logo-box ${sizeClass} company-logo-group ${extraClass}" title="${escapeHtml(title)}"><svg width="60%" height="60%" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 9h1"/><path d="M14 9h1"/><path d="M9 13h1"/><path d="M14 13h1"/><path d="M10 21v-4h4v4"/></svg></div>`;
  }
  if (isSafeLogoUrl(logoUrl)) {
    return `<div class="company-logo-box ${sizeClass} has-img ${extraClass}" title="${escapeHtml(title)}"><img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(title)}"></div>`;
  }
  const initials = companyInitials(entity);
  return `<div class="company-logo-box ${sizeClass} ${extraClass}" title="${escapeHtml(title)}"><span>${escapeHtml(initials)}</span></div>`;
}

export function applyCompanyLogoDisplays(entity, isGroup = false) {
  const sidebarLogo = $("#sidebar-company-logo");
  const topbarLogo = $("#topbar-company-logo");
  if (sidebarLogo) {
    sidebarLogo.outerHTML = renderCompanyLogoBox(entity, "md", "", isGroup).replace('class="company-logo-box', 'id="sidebar-company-logo" class="company-logo-box');
  }
  if (topbarLogo) {
    topbarLogo.outerHTML = renderCompanyLogoBox(entity, "sm", "", isGroup).replace('class="company-logo-box', 'id="topbar-company-logo" class="company-logo-box');
  }
}

export function renderLogoPickerHtml(currentLogoUrl = "", inputName = "logoUrl") {
  const safeVal = isSafeLogoUrl(currentLogoUrl) ? currentLogoUrl : "";
  const activeComp = getActiveCompany();
  return `
    <div class="logo-picker" data-logo-picker>
      <div class="logo-picker-preview-row">
        <div class="logo-picker-preview" id="logo-picker-preview">
          ${renderCompanyLogoBox({ ...(activeComp || {}), logoUrl: safeVal }, "lg")}
        </div>
        <div class="logo-picker-inputs">
          <input type="text" class="filter-control" name="${escapeHtml(inputName)}" id="logo-url-input" value="${escapeHtml(safeVal)}" placeholder="Dán URL logo hoặc chọn biểu tượng / tải ảnh bên dưới...">
          <div class="logo-picker-actions">
            <label class="button button-small logo-upload-btn">
              ↑ Tải ảnh lên
              <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" id="logo-file-input" hidden>
            </label>
            <button type="button" class="button button-small" id="btn-logo-clear">Xóa logo</button>
          </div>
        </div>
      </div>
      <div class="logo-preset-strip">
        ${COMPANY_LOGO_PRESETS.map((p) => `
          <button type="button" class="logo-preset-btn ${safeVal === p.url ? "active" : ""}" data-logo-preset="${escapeHtml(p.url)}" title="${escapeHtml(p.name)}">
            <img src="${escapeHtml(p.url)}" alt="${escapeHtml(p.name)}">
            <span>${escapeHtml(p.name)}</span>
          </button>
        `).join("")}
      </div>
    </div>
  `;
}

export function bindLogoPicker(container, onChange = null) {
  if (!container || typeof container.querySelector !== "function") return;
  const input = $("#logo-url-input", container);
  const fileInput = $("#logo-file-input", container);
  const clearBtn = $("#btn-logo-clear", container);
  const preview = $("#logo-picker-preview", container);
  if (!input || !preview) return;

  const sync = (val) => {
    input.value = val;
    const activeComp = getActiveCompany();
    preview.innerHTML = renderCompanyLogoBox({ ...(activeComp || {}), logoUrl: val }, "lg");
    container.querySelectorAll("[data-logo-preset]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.logoPreset === val);
    });
    if (onChange) onChange(val);
  };

  container.addEventListener("click", (ev) => {
    const presetBtn = ev.target.closest("[data-logo-preset]");
    if (presetBtn) sync(presetBtn.dataset.logoPreset || "");
  });
  input.addEventListener("input", () => sync(input.value.trim()));
  clearBtn?.addEventListener("click", () => sync(""));
  fileInput?.addEventListener("change", (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    if (file.size > 110 * 1024) {
      toast("Ảnh logo nên nhỏ hơn 110KB để lưu nhanh và mượt.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => sync(String(reader.result || ""));
    reader.readAsDataURL(file);
  });
}

export function applyThemeConfig(rawTheme, companyId = state.companyId, persistCache = true) {
  const normalized = { ...normalizeThemeConfig(rawTheme), layoutPreset: "bento" };
  const layout = LAYOUT_PRESETS[0];
  const preset = getThemePreset(normalized.themePreset);
  const effectiveMode = resolveEffectiveMode(normalized.themeMode);
  const accent = normalized.brandAccentColor || preset.accent;
  const accentDark = normalized.brandAccentColor ? darkenHex(accent, 0.16) : preset.accentDark;
  const [r, g, b] = parseHexRgb(accent);

  const root = document.documentElement;
  if (!root.dataset) root.dataset = {};
  root.dataset.layout = "bento";
  root.dataset.themePreset = preset.id;
  root.dataset.themeMode = effectiveMode;
  root.dataset.themeModePref = normalized.themeMode;
  root.style.setProperty("--accent", accent);
  root.style.setProperty("--accent-dark", accentDark);
  root.style.setProperty("--accent-soft", effectiveMode === "dark" ? `rgba(${r}, ${g}, ${b}, 0.18)` : `rgba(${r}, ${g}, ${b}, 0.10)`);
  root.style.setProperty("--accent-soft-hover", effectiveMode === "dark" ? `rgba(${r}, ${g}, ${b}, 0.28)` : `rgba(${r}, ${g}, ${b}, 0.16)`);
  root.style.setProperty("--accent-border", effectiveMode === "dark" ? `rgba(${r}, ${g}, ${b}, 0.38)` : `rgba(${r}, ${g}, ${b}, 0.24)`);
  root.style.setProperty("--accent-ring", `rgba(${r}, ${g}, ${b}, 0.28)`);
  root.style.setProperty("--chart-alt", preset.chartAlt);

  const metaTheme = $('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", effectiveMode === "dark" ? "#0b1120" : "#f8fafc");

  const swatch = $("#theme-studio-swatch");
  const label = $("#theme-studio-label");
  if (swatch) swatch.style.background = accent;
  if (label) label.textContent = `${layout.name.split(" ")[0]} · ${t(effectiveMode === "dark" ? "Tối" : "Sáng")}`;

  document.dispatchEvent(new CustomEvent("yourdms:layout-changed", { detail: normalized }));

  const cacheKey = isGroupContext() ? `group:${state.groupId}` : companyId;
  if (persistCache && cacheKey) {
    writeThemeCache(cacheKey, normalized);
  }
  return normalized;
}

export function applyCachedCompanyTheme(companyId = state.companyId) {
  const cache = readThemeCache();
  const key = isGroupContext() ? `group:${state.groupId}` : companyId;
  const cached = key ? cache[String(key)] : null;
  return applyThemeConfig(cached || DEFAULT_THEME, companyId, false);
}

export function applyCompanyThemeFromSettings(settings, companyId = state.companyId) {
  if (!settings) return applyCachedCompanyTheme(companyId);
  return applyThemeConfig(settings, companyId, true);
}

export function renderThemeControlsHtml(currentTheme) {
  const cfg = { ...normalizeThemeConfig(currentTheme), layoutPreset: "bento" };
  return `
    <div class="theme-controls" data-theme-controls>
      <div class="theme-section">
        <div class="theme-section-title">Bố cục chuẩn hóa hệ thống</div>
        <div class="bento-standard-banner">
          <span class="layout-mini-preview layout-mini-bento" aria-hidden="true"><i></i><i></i><i></i></span>
          <div class="theme-preset-meta">
            <strong>Bento Executive (Chuẩn mặc định)</strong>
            <small>${escapeHtml(t("Sidebar thu gọn, Topbar Logo & tìm nhanh lệnh, Dashboard lưới Bento và Card Grid."))}</small>
          </div>
          <span class="badge badge-info">Đã chuẩn hóa</span>
        </div>
      </div>

      <div class="theme-section">
        <div class="theme-section-title">Bảng màu thương hiệu (preset)</div>
        <div class="theme-preset-grid">
          ${THEME_PRESETS.map((p) => `
            <button type="button" class="theme-preset-card ${cfg.themePreset === p.id ? "active" : ""}" data-theme-preset="${p.id}">
              <span class="theme-preset-dot" style="background:linear-gradient(135deg, ${p.accent}, ${p.chartAlt})"></span>
              <span class="theme-preset-meta">
                <strong>${escapeHtml(p.name)}</strong>
                <small>${escapeHtml(t(p.desc))}</small>
              </span>
            </button>
          `).join("")}
        </div>
      </div>

      <div class="theme-row-split">
        <div class="theme-section">
          <div class="theme-section-title">Chế độ hiển thị</div>
          <div class="theme-mode-group">
            ${THEME_MODES.map((m) => `
              <button type="button" class="theme-mode-btn ${cfg.themeMode === m.id ? "active" : ""}" data-theme-mode="${m.id}">
                <span aria-hidden="true">${m.icon}</span> ${escapeHtml(t(m.label))}
              </button>
            `).join("")}
          </div>
        </div>

        <div class="theme-section">
          <div class="theme-section-title">Màu nhấn tùy chỉnh (tùy chọn)</div>
          <div class="theme-custom-color">
            <input type="color" id="theme-custom-picker" value="${escapeHtml(cfg.brandAccentColor || getThemePreset(cfg.themePreset).accent)}" aria-label="Chọn màu thương hiệu">
            <input type="text" id="theme-custom-hex" class="filter-control" placeholder="#4f46e5 (mặc định preset)" value="${escapeHtml(cfg.brandAccentColor)}" maxlength="7">
            <button type="button" class="button button-small" id="theme-custom-reset">Mặc định</button>
          </div>
        </div>
      </div>
      <input type="hidden" name="layoutPreset" value="${escapeHtml(cfg.layoutPreset)}">
      <input type="hidden" name="themePreset" value="${escapeHtml(cfg.themePreset)}">
      <input type="hidden" name="themeMode" value="${escapeHtml(cfg.themeMode)}">
      <input type="hidden" name="brandAccentColor" value="${escapeHtml(cfg.brandAccentColor)}">
    </div>
  `;
}

export function bindThemeControls(container, onLiveChange = null) {
  if (!container) return;
  const layoutInput = $('input[name="layoutPreset"]', container);
  const presetInput = $('input[name="themePreset"]', container);
  const modeInput = $('input[name="themeMode"]', container);
  const hexHidden = $('input[name="brandAccentColor"]', container);
  const colorPicker = $("#theme-custom-picker", container);
  const hexText = $("#theme-custom-hex", container);
  const resetBtn = $("#theme-custom-reset", container);

  const readDraft = () => ({
    layoutPreset: layoutInput?.value || "bento",
    themePreset: presetInput.value,
    themeMode: modeInput.value,
    brandAccentColor: hexHidden.value
  });

  const syncUi = (draft) => {
    container.querySelectorAll("[data-layout-preset]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.layoutPreset === draft.layoutPreset);
    });
    container.querySelectorAll("[data-theme-preset]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.themePreset === draft.themePreset);
    });
    container.querySelectorAll("[data-theme-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.themeMode === draft.themeMode);
    });
    if (!draft.brandAccentColor && colorPicker) {
      colorPicker.value = getThemePreset(draft.themePreset).accent;
    }
    if (onLiveChange) onLiveChange(draft);
  };

  container.addEventListener("click", (ev) => {
    const layoutBtn = ev.target.closest("[data-layout-preset]");
    if (layoutBtn && layoutInput) {
      layoutInput.value = layoutBtn.dataset.layoutPreset;
      syncUi(readDraft());
      return;
    }
    const presetBtn = ev.target.closest("[data-theme-preset]");
    if (presetBtn) {
      presetInput.value = presetBtn.dataset.themePreset;
      syncUi(readDraft());
      return;
    }
    const modeBtn = ev.target.closest("[data-theme-mode]");
    if (modeBtn) {
      modeInput.value = modeBtn.dataset.themeMode;
      syncUi(readDraft());
    }
  });

  colorPicker?.addEventListener("input", (ev) => {
    const val = ev.target.value.toLowerCase();
    hexHidden.value = val;
    if (hexText) hexText.value = val;
    syncUi(readDraft());
  });

  hexText?.addEventListener("input", (ev) => {
    const val = ev.target.value.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(val)) {
      hexHidden.value = val.toLowerCase();
      if (colorPicker) colorPicker.value = val.toLowerCase();
      syncUi(readDraft());
    } else if (val === "") {
      hexHidden.value = "";
      syncUi(readDraft());
    }
  });

  resetBtn?.addEventListener("click", () => {
    hexHidden.value = "";
    if (hexText) hexText.value = "";
    syncUi(readDraft());
  });
}

export function openThemeStudioModal() {
  const activeCompany = getActiveCompany();
  const groupView = isGroupContext();
  const companyLabel = groupView
    ? `Toàn tập đoàn (${state.companyGroups.find((g) => String(g.id) === String(state.groupId))?.name || "Tập đoàn"})`
    : (activeCompany ? `${activeCompany.name} (${activeCompany.code})` : "Công ty hiện tại");
  const initialTheme = normalizeThemeConfig(state.companySettings);
  const canPersistBackend = isAdminUser() && !groupView;
  let draft = { ...initialTheme };
  let draftLogoUrl = activeCompany?.logoUrl || "";

  const body = `
    <div class="theme-studio-wrap">
      <div class="theme-studio-banner">
        ${renderCompanyLogoBox(activeCompany, "md", "", groupView)}
        <div>
          <strong>${escapeHtml(t(`Đang tùy chỉnh giao diện cho: ${companyLabel}`))}</strong>
          <small>${escapeHtml(t(canPersistBackend
            ? "Thay đổi bố cục, theme và biểu tượng/logo sẽ được lưu đồng bộ lên máy chủ cho công ty này."
            : groupView
              ? "Đang ở chế độ xem toàn tập đoàn: thay đổi chỉ áp dụng xem trước trên trình duyệt. Hãy chọn từng công ty con để lưu cấu hình riêng."
              : "Bạn đang xem trước cục bộ. Cần quyền admin / settings để lưu đồng bộ cho toàn công ty."))}</small>
        </div>
      </div>
      ${!groupView ? `<div class="theme-section" id="studio-logo-section"><div class="theme-section-title">Biểu tượng / Logo riêng của công ty</div>${renderLogoPickerHtml(draftLogoUrl, "studioLogoUrl")}</div>` : ""}
      <div id="theme-studio-controls">${renderThemeControlsHtml(initialTheme)}</div>
      <div class="form-error" id="modal-error"></div>
      <div class="modal-actions">
        <button class="button" type="button" id="btn-theme-cancel">Hủy &amp; khôi phục</button>
        <button class="button button-primary" type="button" id="btn-theme-save">
          ${canPersistBackend ? "Lưu giao diện &amp; logo" : "Áp dụng xem trước"}
        </button>
      </div>
    </div>
  `;

  import("./core.js").then(({ showModal }) => {
    showModal("Studio giao diện & nhận diện công ty", "Chọn kiểu bố cục, bảng màu thương hiệu, chế độ sáng/tối và biểu tượng/logo riêng cho từng công ty.", body, true);

    const controlsRoot = $("#theme-studio-controls");
    bindThemeControls(controlsRoot, (nextDraft) => {
      draft = nextDraft;
      applyThemeConfig(draft, state.companyId, false);
    });

    const logoRoot = $("#studio-logo-section");
    if (logoRoot) {
      bindLogoPicker(logoRoot, (val) => {
        draftLogoUrl = val;
        applyCompanyLogoDisplays({ ...(activeCompany || {}), logoUrl: val }, false);
      });
    }

    const revertAndClose = () => {
      applyThemeConfig(initialTheme, state.companyId, false);
      applyCompanyLogoDisplays(activeCompany, groupView);
      closeModal();
    };

    $("#btn-theme-cancel")?.addEventListener("click", revertAndClose);
    const closeBtn = document.querySelector('[data-action="close-modal"]');
    closeBtn?.addEventListener("click", () => {
      applyThemeConfig(initialTheme, state.companyId, false);
      applyCompanyLogoDisplays(activeCompany, groupView);
    }, { once: true });

    $("#btn-theme-save")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget;
      if (!canPersistBackend) {
        applyThemeConfig(draft, state.companyId, true);
        closeModal();
        toast("Đã áp dụng bố cục & theme xem trước trên trình duyệt.", "success");
        return;
      }
      btn.disabled = true;
      btn.textContent = "Đang lưu...";
      try {
        const updated = await api("/api/dms/company-settings/theme", {
          method: "PUT",
          body: {
            layoutPreset: draft.layoutPreset,
            themePreset: draft.themePreset,
            themeMode: draft.themeMode,
            brandAccentColor: draft.brandAccentColor || "",
            logoUrl: draftLogoUrl || ""
          }
        });
        state.companySettings = updated;
        await loadCompaniesAndSettings();
        applyCompanyThemeFromSettings(updated, state.companyId);
        closeModal();
        toast(`Đã lưu giao diện & logo cho ${activeCompany?.name || "công ty"}.`, "success");
      } catch (err) {
        $("#modal-error").textContent = err.message;
        btn.disabled = false;
        btn.textContent = t("Lưu giao diện & logo");
      }
    });
  });
}
