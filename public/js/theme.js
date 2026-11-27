import { $, api, closeModal, escapeHtml, isAdminUser, state, toast } from "./core.js";
import { t } from "./i18n.js";

const THEME_CACHE_KEY = "yourdms_company_themes_v1";

export const THEME_PRESETS = [
  {
    id: "indigo",
    name: "Indigo Executive",
    desc: "Chuyên nghiệp, sắc nét",
    accent: "#4f46e5",
    accentDark: "#4338ca",
    chartAlt: "#10b981"
  },
  {
    id: "teal",
    name: "Teal Ocean",
    desc: "Tươi mới, hiện đại",
    accent: "#0d9488",
    accentDark: "#0f766e",
    chartAlt: "#3b82f6"
  },
  {
    id: "emerald",
    name: "Emerald Growth",
    desc: "Năng động, tăng trưởng",
    accent: "#059669",
    accentDark: "#047857",
    chartAlt: "#6366f1"
  },
  {
    id: "ocean",
    name: "Cobalt Sky",
    desc: "Tin cậy, chuẩn ERP",
    accent: "#0284c7",
    accentDark: "#0369a1",
    chartAlt: "#14b8a6"
  },
  {
    id: "violet",
    name: "Royal Violet",
    desc: "Sáng tạo, nổi bật",
    accent: "#7c3aed",
    accentDark: "#6d28d9",
    chartAlt: "#06b6d4"
  },
  {
    id: "amber",
    name: "Amber Commerce",
    desc: "Ấm áp, thương mại",
    accent: "#d97706",
    accentDark: "#b45309",
    chartAlt: "#0ea5e9"
  },
  {
    id: "rose",
    name: "Crimson Retail",
    desc: "Mạnh mẽ, bán lẻ",
    accent: "#e11d48",
    accentDark: "#be123c",
    chartAlt: "#0d9488"
  },
  {
    id: "slate",
    name: "Graphite Pro",
    desc: "Tối giản, trung tính",
    accent: "#334155",
    accentDark: "#1e293b",
    chartAlt: "#0ea5e9"
  }
];

export const THEME_MODES = [
  { id: "light", label: "Sáng (light)", icon: "☀" },
  { id: "dark", label: "Tối (dark)", icon: "☾" },
  { id: "system", label: "Hệ thống", icon: "◐" }
];

const DEFAULT_THEME = {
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

function writeThemeCache(companyId, theme) {
  if (!companyId) return;
  try {
    const cache = readThemeCache();
    cache[String(companyId)] = theme;
    localStorage.setItem(THEME_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore storage quota errors
  }
}

export function getThemePreset(presetId) {
  return THEME_PRESETS.find((p) => p.id === String(presetId || "").toLowerCase()) || THEME_PRESETS[0];
}

export function normalizeThemeConfig(source) {
  const preset = getThemePreset(source?.themePreset);
  const rawMode = String(source?.themeMode || "light").toLowerCase();
  const themeMode = THEME_MODES.some((m) => m.id === rawMode) ? rawMode : "light";
  const rawHex = String(source?.brandAccentColor || "").trim();
  const brandAccentColor = /^#[0-9a-fA-F]{6}$/.test(rawHex) ? rawHex.toLowerCase() : "";
  return { themePreset: preset.id, themeMode, brandAccentColor };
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

export function applyThemeConfig(rawTheme, companyId = state.companyId, persistCache = true) {
  const normalized = normalizeThemeConfig(rawTheme);
  const preset = getThemePreset(normalized.themePreset);
  const effectiveMode = resolveEffectiveMode(normalized.themeMode);
  const accent = normalized.brandAccentColor || preset.accent;
  const accentDark = normalized.brandAccentColor ? darkenHex(accent, 0.16) : preset.accentDark;
  const [r, g, b] = parseHexRgb(accent);

  const root = document.documentElement;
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
  if (label) label.textContent = `${preset.name.split(" ")[0]} · ${t(effectiveMode === "dark" ? "Tối" : "Sáng")}`;

  if (persistCache && companyId) {
    writeThemeCache(companyId, normalized);
  }
  return normalized;
}

export function applyCachedCompanyTheme(companyId = state.companyId) {
  const cache = readThemeCache();
  const cached = companyId ? cache[String(companyId)] : null;
  return applyThemeConfig(cached || DEFAULT_THEME, companyId, false);
}

export function applyCompanyThemeFromSettings(settings, companyId = state.companyId) {
  if (!settings) return applyCachedCompanyTheme(companyId);
  return applyThemeConfig(settings, companyId, true);
}

export function renderThemeControlsHtml(currentTheme) {
  const cfg = normalizeThemeConfig(currentTheme);
  return `
    <div class="theme-controls" data-theme-controls>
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
      <input type="hidden" name="themePreset" value="${escapeHtml(cfg.themePreset)}">
      <input type="hidden" name="themeMode" value="${escapeHtml(cfg.themeMode)}">
      <input type="hidden" name="brandAccentColor" value="${escapeHtml(cfg.brandAccentColor)}">
    </div>
  `;
}

export function bindThemeControls(container, onLiveChange = null) {
  if (!container) return;
  const presetInput = $('input[name="themePreset"]', container);
  const modeInput = $('input[name="themeMode"]', container);
  const hexHidden = $('input[name="brandAccentColor"]', container);
  const colorPicker = $("#theme-custom-picker", container);
  const hexText = $("#theme-custom-hex", container);
  const resetBtn = $("#theme-custom-reset", container);

  const readDraft = () => ({
    themePreset: presetInput.value,
    themeMode: modeInput.value,
    brandAccentColor: hexHidden.value
  });

  const syncUi = (draft) => {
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
  const activeCompany = state.companies.find((c) => String(c.id) === String(state.companyId));
  const companyLabel = activeCompany ? `${activeCompany.name} (${activeCompany.code})` : "Công ty hiện tại";
  const initialTheme = normalizeThemeConfig(state.companySettings);
  const canPersistBackend = isAdminUser();
  let draft = { ...initialTheme };

  const body = `
    <div class="theme-studio-wrap">
      <div class="theme-studio-banner">
        <div>
          <strong>${escapeHtml(t(`Đang tùy chỉnh giao diện cho: ${companyLabel}`))}</strong>
          <small>${escapeHtml(t(canPersistBackend
            ? "Thay đổi sẽ được lưu lên máy chủ (CompanySettings) và áp dụng đồng bộ cho công ty này."
            : "Bạn đang xem trước cục bộ. Cần quyền admin / settings để lưu đồng bộ cho toàn công ty."))}</small>
        </div>
      </div>
      <div id="theme-studio-controls">${renderThemeControlsHtml(initialTheme)}</div>
      <div class="form-error" id="modal-error"></div>
      <div class="modal-actions">
        <button class="button" type="button" id="btn-theme-cancel">Hủy &amp; khôi phục</button>
        <button class="button button-primary" type="button" id="btn-theme-save">
          ${canPersistBackend ? "Lưu theme cho công ty" : "Áp dụng xem trước"}
        </button>
      </div>
    </div>
  `;

  import("./core.js").then(({ showModal }) => {
    showModal("Tùy chỉnh theme theo công ty", "Chọn bảng màu thương hiệu và chế độ sáng/tối riêng cho từng công ty.", body, true);

    const controlsRoot = $("#theme-studio-controls");
    bindThemeControls(controlsRoot, (nextDraft) => {
      draft = nextDraft;
      applyThemeConfig(draft, state.companyId, false);
    });

    const revertAndClose = () => {
      applyThemeConfig(initialTheme, state.companyId, false);
      closeModal();
    };

    $("#btn-theme-cancel")?.addEventListener("click", revertAndClose);
    const closeBtn = document.querySelector('[data-action="close-modal"]');
    closeBtn?.addEventListener("click", () => applyThemeConfig(initialTheme, state.companyId, false), { once: true });

    $("#btn-theme-save")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget;
      if (!canPersistBackend) {
        applyThemeConfig(draft, state.companyId, true);
        closeModal();
        toast("Đã áp dụng theme xem trước trên trình duyệt.", "success");
        return;
      }
      btn.disabled = true;
      btn.textContent = "Đang lưu...";
      try {
        const updated = await api("/api/dms/company-settings/theme", {
          method: "PUT",
          body: {
            themePreset: draft.themePreset,
            themeMode: draft.themeMode,
            brandAccentColor: draft.brandAccentColor || ""
          }
        });
        state.companySettings = updated;
        applyCompanyThemeFromSettings(updated, state.companyId);
        closeModal();
        toast(`Đã lưu theme cho ${activeCompany?.name || "công ty"}.`, "success");
      } catch (err) {
        $("#modal-error").textContent = err.message;
        btn.disabled = false;
        btn.textContent = t("Lưu theme cho công ty");
      }
    });
  });
}
