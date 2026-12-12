import {
  $, api, beginViewLoad, isViewActive, escapeHtml, formatValue, getDefaultCurrencyCode, getValue, hasPermission, isAbortError, loadMasterDataSchema,
  normalizeArray, state, getCurrentWeekRange, isValidDateRange, diffDays, formatDateDisplay, formatDateInput, isMtEmployee, statusBadge, toast
} from "./core.js";
import { t } from "./i18n.js";
import { DMS_ROLE_OPTIONS, pageHeading, setBreadcrumbs, renderTabs, loadingPanel } from "./pages-config.js";
import { openThemeStudioModal } from "./theme.js";
import { channelDisplayConfig, filterChannelColumns, renderDataTable, selectOptionsHtml, showLoadError, staticOptionsHtml } from "./ui-table.js";
import { bindDataTransferToolbar, dataTransferButtonsHtml } from "./data-transfer.js";
import { getViewState } from "./view-state.js";

/**
 * Phase 3h: slice Báo cáo. Dashboard, Tổng quan nhân viên và Báo cáo quản trị dùng state riêng (`getViewState`),
 * mỗi lượt tải mở `beginViewLoad` và gắn tín hiệu hủy, lỗi tải hiện khung lỗi kèm "Thử lại". Biểu đồ dashboard lấy
 * doanh số theo ngày từ `GET /api/dms/reports/sales-daily` (tính theo múi giờ công ty) thay cho việc tải toàn bộ đơn về
 * trình duyệt. Nhãn Kênh (GT/MT) ẩn khi ngành hoặc công ty tắt trường Kênh của điểm bán. Ở chế độ tập đoàn bảng tự thêm
 * cột Công ty từ `companyName` BE trả về.
 */

export const SALES_REPORT_TABS = Object.freeze(["grid", "orders", "leads", "birthdays"]);
const DASHBOARD_RANGES = [["today", "Hôm nay"], ["week", "Tuần này"], ["7", "7 ngày"], ["30", "30 ngày"], ["month", "Tháng này"]];

/** Cấu hình hiện/ẩn Kênh theo schema điểm bán; lỗi hoặc chưa có schema thì hiện như cũ. */
async function fetchChannelConfig(signal) {
  try {
    return channelDisplayConfig(await loadMasterDataSchema("outlet", signal ? { signal } : {}));
  } catch {
    return channelDisplayConfig(null);
  }
}

/** Khoảng ngày của nút chọn nhanh trên dashboard. Trả `{ from, to }` dạng yyyy-MM-dd. */
export function dashboardPresetRange(preset, now = new Date()) {
  const today = formatDateInput(now);
  if (preset === "week") return getCurrentWeekRange();
  if (preset === "today") return { from: today, to: today };
  if (preset === "7" || preset === "30") {
    return { from: formatDateInput(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (Number(preset) - 1))), to: today };
  }
  if (preset === "month") {
    return {
      from: formatDateInput(new Date(now.getFullYear(), now.getMonth(), 1)),
      to: formatDateInput(new Date(now.getFullYear(), now.getMonth() + 1, 0))
    };
  }
  return null;
}

/**
 * Chuyển kết quả `GET /reports/sales-daily` thành các cột ngày cho biểu đồ, đủ mọi ngày trong khoảng (ngày không có
 * dữ liệu là 0). Ngày đã tính theo múi giờ công ty ở BE nên không quy đổi lại.
 */
export function salesDailyBuckets(from, to, data) {
  const byDay = new Map(normalizeArray(data?.days).map((d) => [String(d.date).slice(0, 10), d]));
  const count = Math.max(0, diffDays(from, to) + 1);
  const buckets = [];
  for (let i = 0; i < count; i += 1) {
    const d = new Date(`${from}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    const key = d.toISOString().slice(0, 10);
    const day = byDay.get(key);
    buckets.push({ key, sellIn: Number(day?.sellInValue || 0), sellOut: Number(day?.sellOutValue || 0) });
  }
  return buckets;
}

function statCardsHtml(cards) {
  return cards.map((c) => `
      <article class="stat-card ${c.featured ? "bento-featured" : ""}">
        <div class="stat-top"><span>${escapeHtml(t(c.label))}</span>${c.icon ? `<span class="stat-icon ${c.color || ""}">${c.icon}</span>` : ""}</div>
        <div class="stat-number">${escapeHtml(c.val)}</div>
        ${c.note ? `<div class="stat-note">${escapeHtml(c.note)}</div>` : ""}
      </article>
    `).join("");
}

// ===== 1. DASHBOARD TỔNG QUAN =====

export async function renderDashboard(content) {
  setBreadcrumbs("Tổng quan");
  const week = getCurrentWeekRange();
  const view = getViewState("dashboard", { range: "week", from: week.from, to: week.to });

  content.innerHTML = `
    ${pageHeading(
      "Tổng quan điều hành",
      "Theo dõi vận hành Sell-in, Sell-out, mạng lưới phân phối và độ phủ thị trường.",
      `<span class="hero-channel-pill" id="dash-period-pill">${escapeHtml(t("Kỳ doanh số: Đang tải..."))}</span>
       <button class="button" id="btn-hero-studio" type="button" data-write-action>🎨 ${escapeHtml(t("Giao diện & logo"))}</button>`
    )}

    <div class="panel dashboard-filter-panel">
      <div class="toolbar-left">
        <div class="quick-range-chips" role="group" aria-label="${escapeHtml(t("Chọn nhanh thời gian"))}">
          ${DASHBOARD_RANGES.map(([val, lbl]) =>
            `<button type="button" class="range-chip ${view.range === val ? "active" : ""}" data-range-chip="${val}">${escapeHtml(t(lbl))}</button>`
          ).join("")}
        </div>
        <label class="field">${escapeHtml(t("Từ ngày"))}<input id="dashboard-from" class="filter-control" type="date" value="${escapeHtml(view.from)}"></label>
        <label class="field">${escapeHtml(t("Đến ngày"))}<input id="dashboard-to" class="filter-control" type="date" value="${escapeHtml(view.to)}"></label>
        <button class="button button-primary" id="btn-apply-dashboard" type="button">${escapeHtml(t("Áp dụng"))}</button>
      </div>
    </div>

    <div class="bento-kpi-grid" id="dashboard-stats">${[0, 1, 2, 3, 4].map((idx) => `<div class="stat-card ${idx === 0 ? "bento-featured" : ""}"><div class="skeleton" style="height:13px;width:62%"></div><div class="skeleton" style="height:27px;width:48%;margin-top:18px"></div><div class="skeleton" style="height:10px;width:72%;margin-top:8px"></div></div>`).join("")}</div>

    <div class="dashboard-grid">
      <section class="panel bento-chart-panel">
        <div class="panel-header">
          <div>
            <h2>${escapeHtml(t("Diễn biến doanh số theo ngày"))}</h2>
            <div id="dashboard-chart-period" class="panel-subtitle"></div>
          </div>
          <div class="chart-legend">
            <span class="legend-key"><span class="legend-dot"></span> Sell-out</span>
            <span class="legend-key"><span class="legend-dot alt"></span> Sell-in</span>
          </div>
        </div>
        <div id="dashboard-chart" class="chart-area"><div class="loading-state">${escapeHtml(t("Đang tải báo cáo..."))}</div></div>
      </section>

      <section class="panel bento-side-panel">
        <div class="panel-header">
          <div>
            <h2 id="dash-side-title">${escapeHtml(t("Tác vụ cần xử lý"))}</h2>
            <div class="panel-subtitle">${escapeHtml(t("Truy cập nhanh theo luồng công việc"))}</div>
          </div>
        </div>
        <div class="channel-split-box" id="dash-channel-split" hidden>
          <div class="channel-split-labels">
            <span>${escapeHtml(t("Kênh GT"))}: <strong id="dash-gt-count">0</strong></span>
            <span>${escapeHtml(t("Kênh MT"))}: <strong id="dash-mt-count">0</strong></span>
          </div>
          <div class="channel-progress-track">
            <div class="channel-progress-gt" id="dash-gt-bar" style="width:50%"></div>
          </div>
        </div>
        <div class="quick-list bento-alerts-list">
          <button class="quick-item" data-page="approvals" type="button"><span class="quick-icon">✓</span><span class="quick-copy"><strong>${escapeHtml(t("Phê duyệt DOA chờ xử lý"))}</strong><small>${escapeHtml(t("Điểm bán, lead, tuyến, lịch công tác"))}</small></span><span class="quick-count" id="dash-pending-approvals">—</span></button>
          <button class="quick-item" data-page="sellout" type="button"><span class="quick-icon">▤</span><span class="quick-copy"><strong>${escapeHtml(t("Đơn sell-out chờ xác nhận"))}</strong><small id="dash-autocancel-rule">${escapeHtml(t("Tự hủy theo cấu hình công ty"))}</small></span><span class="quick-count" id="dash-open-sellout">—</span></button>
          <button class="quick-item quick-item-alert" data-page="sellout" type="button"><span class="quick-icon">⏱</span><span class="quick-copy"><strong>${escapeHtml(t("Cảnh báo: đơn quá hạn tự hủy (30 ngày)"))}</strong><small id="dash-cutoff-rule">${escapeHtml(t("Kỳ doanh số & mốc chốt"))}</small></span><span class="quick-count" id="dash-expired-cancelled">0</span></button>
          <button class="quick-item" data-page="outlets" type="button"><span class="quick-icon">⌂</span><span class="quick-copy"><strong>${escapeHtml(t("Điểm bán hoạt động"))}</strong><small id="dash-outlet-split"></small></span><span class="quick-count" id="dash-active-outlets">—</span></button>
          <button class="quick-item" data-page="visits" type="button"><span class="quick-icon">⚑</span><span class="quick-copy"><strong>${escapeHtml(t("Lượt viếng thăm 30 ngày"))}</strong><small>${escapeHtml(t("Mọi điểm bán"))}</small></span><span class="quick-count" id="dash-visits-30d">—</span></button>
        </div>
      </section>
    </div>`;

  $("#btn-hero-studio")?.addEventListener("click", () => openThemeStudioModal());
  const clearActiveChip = () => content.querySelectorAll("[data-range-chip]").forEach((c) => c.classList.remove("active"));
  content.querySelectorAll("[data-range-chip]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const range = dashboardPresetRange(chip.dataset.rangeChip);
      if (!range) return;
      view.range = chip.dataset.rangeChip;
      view.from = range.from;
      view.to = range.to;
      $("#dashboard-from").value = view.from;
      $("#dashboard-to").value = view.to;
      content.querySelectorAll("[data-range-chip]").forEach((c) => c.classList.toggle("active", c === chip));
      loadDashboardData(content, view);
    });
  });
  $("#dashboard-from").addEventListener("change", clearActiveChip);
  $("#dashboard-to").addEventListener("change", clearActiveChip);
  $("#btn-apply-dashboard").addEventListener("click", () => {
    const from = $("#dashboard-from").value;
    const to = $("#dashboard-to").value;
    if (!isValidDateRange(from, to, 366)) {
      toast("Khoảng thời gian không hợp lệ (tối đa 366 ngày).", "error");
      return;
    }
    view.range = "custom";
    view.from = from;
    view.to = to;
    loadDashboardData(content, view);
  });

  await loadDashboardData(content, view);
}

/** Doanh số theo ngày; BE cũ chưa có API (404) thì cộng dồn từ danh sách đơn như trước. */
async function fetchSalesDaily(from, to, signal) {
  const params = new URLSearchParams({ from, to });
  try {
    return await api(`/api/dms/reports/sales-daily?${params}`, { signal });
  } catch (error) {
    if (Number(error?.status) !== 404) throw error;
    return salesDailyFromOrders(from, to, signal);
  }
}

async function salesDailyFromOrders(from, to, signal) {
  const paramsFrom = new Date(`${from}T00:00:00`).toISOString();
  const paramsTo = new Date(`${to}T23:59:59.999`).toISOString();
  const days = new Map();
  const totals = { sellInValue: 0, sellOutValue: 0 };
  for (const orderType of ["SellIn", "SellOut"]) {
    for (let page = 1; page <= 20; page += 1) {
      const params = new URLSearchParams({ orderType, from: paramsFrom, to: paramsTo, page: String(page), pageSize: "200" });
      const data = await api(`/api/dms/orders?${params}`, { signal });
      const items = normalizeArray(data);
      for (const o of items) {
        const key = formatDateInput(new Date(getValue(o, "createdAt")));
        const day = days.get(key) || { date: key, sellInValue: 0, sellOutValue: 0 };
        const field = orderType === "SellIn" ? "sellInValue" : "sellOutValue";
        day[field] += Number(getValue(o, "total") || 0);
        totals[field] += Number(getValue(o, "total") || 0);
        days.set(key, day);
      }
      if (items.length < 200) break;
    }
  }
  return { days: [...days.values()], totals };
}

async function loadDashboardData(content, view) {
  const loadTicket = beginViewLoad(content, "loadDashboardData");
  const { from, to } = view;
  const chart = $("#dashboard-chart");
  if (!isValidDateRange(from, to, 366)) {
    if (chart) chart.innerHTML = `<div class="error-state">${escapeHtml(t("Khoảng thời gian không hợp lệ (tối đa 366 ngày)."))}</div>`;
    return;
  }
  $("#dashboard-chart-period").textContent = `${t("Từ")} ${formatDateDisplay(from)} ${t("đến")} ${formatDateDisplay(to)}`;

  const canViewReports = hasPermission("reports", "view");
  const canViewApprovals = hasPermission("approvals", "view");
  const canViewSales = !isMtEmployee() && (canViewReports || hasPermission("orders", "view"));
  const currency = getDefaultCurrencyCode();
  const retry = () => loadDashboardData(content, view);

  try {
    const [overview, pendingApprovals, sales, channelConfig] = await Promise.all([
      canViewReports ? api("/api/dms/reports/overview", { signal: loadTicket.signal }) : Promise.resolve(null),
      canViewReports && canViewApprovals
        ? api("/api/approvals/requests?status=Pending&page=1&pageSize=50", { signal: loadTicket.signal }).catch((e) => { if (isAbortError(e)) throw e; return null; })
        : Promise.resolve(null),
      canViewSales ? fetchSalesDaily(from, to, loadTicket.signal) : Promise.resolve(null),
      fetchChannelConfig(loadTicket.signal)
    ]);
    if (!loadTicket.isCurrent()) return;

    const sellInValue = Number(sales?.totals?.sellInValue || 0);
    const sellOutValue = Number(sales?.totals?.sellOutValue || 0);

    if (!canViewReports) {
      if ($("#dash-period-pill")) $("#dash-period-pill").textContent = t("Không gian làm việc theo phân quyền");
      $("#dashboard-stats").innerHTML = `
        <article class="stat-card bento-featured"><div class="stat-top"><span>${escapeHtml(t("Chế độ phân quyền"))}</span></div><div class="stat-number" style="font-size:18px">${escapeHtml(t("Đã đăng nhập Web Portal"))}</div><div class="stat-note">${escapeHtml(t("Chọn các chức năng được cấp quyền ở thanh menu bên trái."))}</div></article>
        ${canViewSales ? statCardsHtml([{ label: "Doanh số sell-out", val: formatValue(sellOutValue, "total", currency) }, { label: "Giá trị sell-in", val: formatValue(sellInValue, "total", currency) }]) : ""}`;
      if (canViewSales) renderSalesChart(chart, { from, to, buckets: salesDailyBuckets(from, to, sales) });
      else chart.innerHTML = `<div class="empty-state"><strong>${escapeHtml(t("Biểu đồ doanh số"))}</strong>${escapeHtml(t("Tài khoản hiện tại không được phân quyền xem báo cáo tổng hợp."))}</div>`;
      return;
    }

    const gtOutlets = Number(overview?.activeGtOutlets ?? 0);
    const mtOutlets = Number(overview?.activeMtOutlets ?? 0);
    const totalOutlets = Math.max(1, gtOutlets + mtOutlets);
    const gtPct = Math.round((gtOutlets / totalOutlets) * 100);
    const split = $("#dash-channel-split");
    if (split) split.hidden = !channelConfig.showChannel;
    if ($("#dash-side-title")) $("#dash-side-title").textContent = t(channelConfig.showChannel ? "Phân bổ kênh & tác vụ cần xử lý" : "Tác vụ cần xử lý");
    if ($("#dash-gt-count")) $("#dash-gt-count").textContent = String(gtOutlets);
    if ($("#dash-mt-count")) $("#dash-mt-count").textContent = String(mtOutlets);
    if ($("#dash-gt-bar")) $("#dash-gt-bar").style.width = `${gtOutlets + mtOutlets === 0 ? 50 : gtPct}%`;

    const showNetwork = channelConfig.showChain !== false;
    const cards = [
      { featured: true, label: "Doanh số sell-out", val: formatValue(sellOutValue, "total", currency), icon: "▤", color: "orange" },
      { label: "Giá trị sell-in", val: formatValue(sellInValue, "total", currency), icon: "▧", color: "green" },
      showNetwork
        ? { label: "Mạng lưới NPP & chuỗi", val: `${overview?.distributors ?? 0} / ${overview?.chains ?? 0}`, icon: "◎" }
        : { label: "Nhà phân phối hoạt động", val: String(overview?.distributors ?? 0), icon: "◎" },
      { label: "Đội ngũ thị trường", val: String(overview?.activeFieldSales ?? 0), icon: "♙" },
      {
        label: `${t("Doanh số kỳ")} ${overview?.currentSalesPeriod || t("hiện tại")}`,
        val: formatValue(Number(overview?.currentPeriodSellOutValue ?? overview?.sellOutValue30Days ?? 0), "total", currency),
        icon: "▥",
        color: "pink"
      }
    ];
    $("#dashboard-stats").innerHTML = statCardsHtml(cards);

    const autoHours = Number(overview?.sellOutAutoCancelHours ?? 48);
    const cutoffDay = Number(overview?.salesPeriodCutoffDay ?? 0);
    const cutoffHour = Number(overview?.salesPeriodCutoffHour ?? 24);
    const expiredCount = Number(overview?.expiredCancelledOrders ?? 0);
    const cutoffText = cutoffDay > 0 ? `${t("ngày")} ${cutoffDay}` : t("cuối tháng");
    if ($("#dash-period-pill")) $("#dash-period-pill").textContent = `${t("Kỳ")} ${overview?.currentSalesPeriod || "—"} · ${t("Chốt")} ${cutoffText} ${t("lúc")} ${cutoffHour}h`;
    if ($("#dash-autocancel-rule")) {
      $("#dash-autocancel-rule").textContent = autoHours > 0
        ? `${t("Tự động hủy nếu quá")} ${autoHours}h ${t("chưa xác nhận")}`
        : t("Đang tắt tự hủy quá hạn");
    }
    if ($("#dash-cutoff-rule")) $("#dash-cutoff-rule").textContent = `${t("Quá")} ${cutoffText} (${cutoffHour}h) ${t("chuyển kỳ sau")}`;

    const pendingCount = pendingApprovals && typeof pendingApprovals === "object" && !Array.isArray(pendingApprovals) && pendingApprovals.total !== undefined
      ? Number(pendingApprovals.total)
      : normalizeArray(pendingApprovals).length;
    $("#dash-pending-approvals").textContent = canViewApprovals ? String(pendingCount) : "—";
    $("#dash-open-sellout").textContent = String(overview?.openSellOutOrders ?? 0);
    const expEl = $("#dash-expired-cancelled");
    if (expEl) {
      expEl.textContent = String(expiredCount);
      expEl.closest(".quick-item")?.classList.toggle("is-warning", expiredCount > 0);
    }
    $("#dash-active-outlets").textContent = String(overview?.activeOutlets ?? 0);
    $("#dash-outlet-split").textContent = channelConfig.showChannel ? `GT: ${gtOutlets} · MT: ${mtOutlets}` : "";
    $("#dash-visits-30d").textContent = String(overview?.fieldVisits30Days ?? 0);

    if (isMtEmployee()) {
      chart.innerHTML = `<div class="empty-state"><strong>${escapeHtml(t("Tài khoản kênh MT"))}</strong>${escapeHtml(t("Kênh MT không phát sinh đơn hàng Sell-in / Sell-out."))}</div>`;
    } else if (canViewSales) {
      renderSalesChart(chart, { from, to, buckets: salesDailyBuckets(from, to, sales) });
    } else {
      chart.innerHTML = `<div class="empty-state"><strong>${escapeHtml(t("Biểu đồ doanh số"))}</strong>${escapeHtml(t("Tài khoản hiện tại không được phân quyền xem đơn hàng."))}</div>`;
    }
  } catch (error) {
    if (!loadTicket.isCurrent()) return;
    showLoadError($("#dashboard-stats"), error, retry);
    if (!isAbortError(error) && chart) chart.innerHTML = "";
  }
}

function renderSalesChart(container, { buckets }) {
  if (!container) return;
  if (!buckets.length) {
    container.innerHTML = `<div class="empty-state"><strong>${escapeHtml(t("Không có dữ liệu trong khoảng lọc."))}</strong></div>`;
    return;
  }
  const rawMax = Math.max(0, ...buckets.map((b) => Math.max(b.sellIn, b.sellOut)));
  const max = rawMax > 0 ? rawMax : 1000;
  const coords = (key) => buckets.map((b, idx) => {
    const x = buckets.length === 1 ? 50 : 2 + (idx / (buckets.length - 1)) * 96;
    const y = 92 - (b[key] / max) * 76;
    return [x, y];
  });
  const sellOutPts = coords("sellOut");
  const sellInPts = coords("sellIn");
  const toPointsStr = (pts) => pts.map(([x, y]) => `${x},${y}`).join(" ");
  const toAreaStr = (pts) => {
    if (!pts.length) return "";
    return `${pts[0][0]},94 ${toPointsStr(pts)} ${pts[pts.length - 1][0]},94`;
  };
  const curCode = getDefaultCurrencyCode();
  const topLabel = formatValue(max, "total", curCode);
  const midLabel = formatValue(max * 0.5, "total", curCode);
  const labelIndexes = [...new Set([0, Math.floor((buckets.length - 1) / 2), buckets.length - 1])];
  container.innerHTML = `<div class="chart-y-labels"><span>${escapeHtml(topLabel)}</span><span>${escapeHtml(midLabel)}</span><span>0</span></div><div class="chart-grid"><span></span><span></span><span></span></div><svg class="chart-svg" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(t("Biểu đồ doanh số sell-out và sell-in theo ngày"))}"><defs><linearGradient id="grad-sellout" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--accent)" stop-opacity="0.24"/><stop offset="100%" stop-color="var(--accent)" stop-opacity="0.01"/></linearGradient><linearGradient id="grad-sellin" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--chart-alt)" stop-opacity="0.18"/><stop offset="100%" stop-color="var(--chart-alt)" stop-opacity="0.01"/></linearGradient></defs><polygon points="${toAreaStr(sellOutPts)}" fill="url(#grad-sellout)"/><polygon points="${toAreaStr(sellInPts)}" fill="url(#grad-sellin)"/><polyline points="${toPointsStr(sellOutPts)}" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><polyline points="${toPointsStr(sellInPts)}" fill="none" stroke="var(--chart-alt)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg><div class="chart-x-labels">${labelIndexes.map((idx) => `<span>${escapeHtml(formatDateDisplay(buckets[idx].key))}</span>`).join("")}</div>`;
}

// ===== 2. TỔNG QUAN NHÂN VIÊN ĐI LÀM =====

/** Tham số xuất CSV chấm công tổng hợp: cùng khoảng ngày và vai trò với màn xem. */
export function attendanceExportQuery(view) {
  const params = new URLSearchParams({ from: view.from, to: view.to });
  if (view.role) params.set("dmsRole", view.role);
  return params.toString();
}

export async function renderAttendanceOverviewDashboard(content) {
  setBreadcrumbs("Tổng quan nhân viên");
  const today = formatDateInput(new Date());
  const view = getViewState("attendance-overview", { from: today, to: today, role: "" });

  content.innerHTML = `
    ${pageHeading(
      "Dashboard tổng quan nhân viên đi làm",
      "Theo dõi chuyên cần, chấm công nội tuyến/ngoại tuyến theo vai trò & cấp bậc; dữ liệu tự động tải lại mỗi lần vào màn hình.",
      dataTransferButtonsHtml("attendance-overview", { allowImport: false })
    )}
    <div class="dashboard-filter-bar bento-filter-card" style="margin-bottom:14px">
      <div class="dashboard-filter-dates">
        <label class="date-field"><span>${escapeHtml(t("Từ ngày"))}</span><input id="att-from" type="date" value="${escapeHtml(view.from)}"></label>
        <label class="date-field"><span>${escapeHtml(t("Đến ngày"))}</span><input id="att-to" type="date" value="${escapeHtml(view.to)}"></label>
        <label class="date-field"><span>${escapeHtml(t("Vai trò"))}</span><select id="att-role-filter" class="filter-control">${staticOptionsHtml(DMS_ROLE_OPTIONS, view.role, "Tất cả vai trò")}</select></label>
        <button class="button button-primary" id="btn-att-reload" type="button">${escapeHtml(t("Tải lại dữ liệu"))}</button>
      </div>
    </div>
    <div class="stat-grid bento-kpi-grid" id="att-dash-stats"></div>
    <section class="panel" style="margin-top:14px">
      <div class="panel-header">
        <div>
          <h2>${escapeHtml(t("Phân bổ đi làm theo vai trò & cấp bậc"))}</h2>
          <div class="panel-subtitle" id="att-dash-scope-note">${escapeHtml(t("Đang tải..."))}</div>
        </div>
      </div>
      <div id="att-role-breakdown" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px"></div>
    </section>
    <section class="panel" style="margin-top:14px">
      <div class="panel-header">
        <div><h2>${escapeHtml(t("Chi tiết chấm công nhân viên"))}</h2></div>
      </div>
      <div id="att-dash-table">${loadingPanel()}</div>
    </section>
  `;

  const bindExport = () => bindDataTransferToolbar(content, "attendance-overview", { exportQuery: attendanceExportQuery(view) });

  const loadAttendanceDashboard = async () => {
    const loadTicket = beginViewLoad(content, "loadAttendanceDashboard");
    const from = $("#att-from")?.value || today;
    const to = $("#att-to")?.value || from;
    if (!isValidDateRange(from, to, 366)) {
      toast("Khoảng thời gian không hợp lệ (tối đa 366 ngày).", "error");
      return;
    }
    view.from = from;
    view.to = to;
    view.role = $("#att-role-filter")?.value || "";

    const params = new URLSearchParams({ from, to });
    if (view.role) params.set("dmsRole", view.role);

    try {
      const [data, channelConfig] = await Promise.all([
        api(`/api/dms/reports/attendance-overview?${params.toString()}`, { signal: loadTicket.signal }),
        fetchChannelConfig(loadTicket.signal)
      ]);
      if (!loadTicket.isCurrent()) return;
      const s = data?.summary || {};
      $("#att-dash-stats").innerHTML = statCardsHtml([
        { featured: true, label: "Tổng nhân sự trong phạm vi", val: String(s.totalEmployees ?? 0), icon: "♙", color: "orange" },
        { label: "Đã đi làm", val: `${s.checkedInEmployees ?? 0} (${s.workingRatePercent ?? 0}%)`, icon: "✓", color: "green" },
        { label: "Chấm công đúng quy định", val: String(s.onTimeCount ?? 0), icon: "◎" },
        { label: "Chấm công ngoại tuyến", val: String(s.offlineCheckInCount ?? 0), icon: "⚑" },
        { label: "Chưa chấm công", val: String(s.absentCount ?? 0), icon: "⏱", color: "pink" }
      ]);

      if ($("#att-dash-scope-note")) {
        $("#att-dash-scope-note").textContent = `${t("Phạm vi xem")}: ${data?.roleScope || "Admin"} · ${t("Cập nhật lúc")} ${formatValue(data?.loadedAtUtc, "createdAt")}`;
      }

      const byRole = normalizeArray(data?.byRole);
      $("#att-role-breakdown").innerHTML = byRole.length
        ? byRole.map((r) => {
            const pct = r.total > 0 ? Math.round((r.checkedIn * 100) / r.total) : 0;
            return `
              <div class="detail-route-stat">
                <small>${escapeHtml(r.dmsRole || "NV")}</small>
                <strong>${escapeHtml(String(r.checkedIn))} / ${escapeHtml(String(r.total))} ${escapeHtml(t("đi làm"))} (${pct}%)</strong>
                <div class="channel-progress-track" style="margin-top:6px"><div class="channel-progress-gt" style="width:${pct}%"></div></div>
              </div>
            `;
          }).join("")
        : `<div class="empty-state">${escapeHtml(t("Chưa có dữ liệu theo vai trò."))}</div>`;

      renderDataTable($("#att-dash-table"), {
        tableKey: "attendance-overview-dashboard",
        rows: normalizeArray(data?.items),
        columns: filterChannelColumns([
          ["employeeNumber", "Mã NV"],
          ["fullName", "Họ tên"],
          ["dmsRole", "Vai trò"],
          ["businessChannel", "Kênh"],
          ["checkInCount", "Lượt check-in"],
          ["checkOutCount", "Lượt check-out"],
          ["offlineCount", "Ngoại tuyến"],
          ["firstCheckInAt", "Giờ vào đầu", (r) => escapeHtml(r.firstCheckInAt ? formatValue(r.firstCheckInAt, "createdAt") : "—")],
          ["lastCheckOutAt", "Giờ ra cuối", (r) => escapeHtml(r.lastCheckOutAt ? formatValue(r.lastCheckOutAt, "createdAt") : "—")],
          ["attendanceStatus", "Trạng thái đi làm", (r) => statusBadge(r.attendanceStatus === "Đủ công" ? "Active" : r.attendanceStatus === "Ngoại tuyến" ? "PendingApproval" : "Inactive", r.attendanceStatus || "—")]
        ], channelConfig),
        emptyText: "Không có nhân sự trong phạm vi lọc."
      });
      bindExport();
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      showLoadError($("#att-dash-table"), e, loadAttendanceDashboard);
    }
  };

  bindExport();
  $("#btn-att-reload")?.addEventListener("click", loadAttendanceDashboard);
  $("#att-role-filter")?.addEventListener("change", loadAttendanceDashboard);
  await loadAttendanceDashboard();
}

// ===== 3. BÁO CÁO QUẢN TRỊ =====

/** Ngày yyyy-MM-dd theo giờ máy người dùng thành mốc ISO đầu/cuối ngày cho API nhận DateTimeOffset. */
export function localDayBoundsIso(from, to) {
  return {
    from: new Date(`${from}T00:00:00`).toISOString(),
    to: new Date(`${to}T23:59:59.999`).toISOString()
  };
}

export async function renderSalesReport(content) {
  setBreadcrumbs("Báo cáo quản trị");
  if (!SALES_REPORT_TABS.includes(state.tab)) state.tab = "grid";
  const tab = state.tab;
  const defaultTo = formatDateInput(new Date());
  const defaultFrom = formatDateInput(new Date(Date.now() - 29 * 86400000));
  const view = getViewState(`sales-report-${tab}`, { filters: { from: defaultFrom, to: defaultTo, distributorId: "", orderType: "" } });
  const tabs = [
    { label: "Lưới sell-out", value: "grid" },
    { label: "Tổng hợp đơn hàng", value: "orders" },
    { label: "Phễu CRM lead", value: "leads" },
    { label: "Sinh nhật điểm bán", value: "birthdays" }
  ];
  content.innerHTML = `${pageHeading("Báo cáo quản trị", "Phân tích doanh số sell-out, tổng hợp đơn hàng, tỷ lệ chuyển đổi lead và sinh nhật điểm bán.")}${renderTabs(tabs, tab)}<div id="report-region">${loadingPanel()}</div>`;
  const region = $("#report-region");
  const dateFilterHtml = () => `<label class="field">${escapeHtml(t("Từ"))}<input id="rep-from" class="filter-control" type="date" value="${escapeHtml(view.filters.from)}"></label><label class="field">${escapeHtml(t("Đến"))}<input id="rep-to" class="filter-control" type="date" value="${escapeHtml(view.filters.to)}"></label>`;
  const readDateFilters = () => {
    const from = $("#rep-from")?.value || defaultFrom;
    const to = $("#rep-to")?.value || defaultTo;
    if (!isValidDateRange(from, to, 366)) {
      toast("Khoảng thời gian không hợp lệ (tối đa 366 ngày).", "error");
      return false;
    }
    view.filters.from = from;
    view.filters.to = to;
    return true;
  };

  async function loadReport() {
    const loadTicket = beginViewLoad(content, "loadReport");
    const signal = loadTicket.signal;
    try {
      if (tab === "grid") {
        const params = new URLSearchParams({ from: view.filters.from, to: view.filters.to });
        if (view.filters.distributorId) params.set("distributorId", view.filters.distributorId);
        const [dists, res] = await Promise.all([
          api("/api/dms/distributors?page=1&pageSize=200", { signal }).catch((e) => { if (isAbortError(e)) throw e; return []; }),
          api(`/api/dms/reports/sales-out-grid?${params}`, { signal })
        ]);
        if (!loadTicket.isCurrent()) return;
        renderDataTable(region, {
          tableKey: "sales-report-grid",
          rows: normalizeArray(res?.rows || res?.Rows || []),
          disableSearch: true,
          toolbarHtml: `${dateFilterHtml()}<select id="rep-dist" class="filter-control" aria-label="${escapeHtml(t("Nhà phân phối"))}">${selectOptionsHtml(normalizeArray(dists), view.filters.distributorId, "Tất cả NPP")}</select><button class="button button-primary button-small" id="btn-rep-load" type="button">${escapeHtml(t("Lọc"))}</button>`,
          columns: [
            ["date", "Ngày"], ["distributorName", "Nhà phân phối"], ["employeeName", "Nhân sự"], ["role", "Vai trò"],
            ["orderCount", "Số đơn"], ["orderedValue", "Giá trị đặt"],
            ["deliveredValue", "Giá trị giao"], ["outstandingValue", "Còn lại"]
          ],
          emptyText: "Không có đơn sell-out hoàn tất trong khoảng lọc."
        });
        $("#btn-rep-load")?.addEventListener("click", () => {
          if (!readDateFilters()) return;
          view.filters.distributorId = $("#rep-dist")?.value || "";
          loadReport();
        });
      } else if (tab === "orders") {
        const bounds = localDayBoundsIso(view.filters.from, view.filters.to);
        const params = new URLSearchParams(bounds);
        if (view.filters.orderType) params.set("orderType", view.filters.orderType);
        const res = await api(`/api/dms/reports/orders?${params}`, { signal });
        if (!loadTicket.isCurrent()) return;
        const orderType = view.filters.orderType;
        renderDataTable(region, {
          tableKey: "sales-report-orders",
          rows: normalizeArray(res?.groups || res?.Groups || []),
          disableSearch: true,
          toolbarHtml: `${dateFilterHtml()}<select id="rep-otype" class="filter-control" aria-label="${escapeHtml(t("Loại đơn"))}"><option value="">${escapeHtml(t("Tất cả loại đơn"))}</option><option value="SellOut" ${orderType === "SellOut" ? "selected" : ""}>${escapeHtml(t("Đơn bán (sell-out)"))}</option><option value="SellIn" ${orderType === "SellIn" ? "selected" : ""}>${escapeHtml(t("Đơn nhập (sell-in)"))}</option></select><button class="button button-primary button-small" id="btn-rep-load" type="button">${escapeHtml(t("Lọc"))}</button>`,
          columns: [
            ["distributorName", "Nhà phân phối"], ["orderType", "Loại đơn", (r) => escapeHtml(t(r.orderType === "SellIn" ? "Đơn nhập (sell-in)" : r.orderType === "SellOut" ? "Đơn bán (sell-out)" : (r.orderType || "—")))], ["orderStatus", "Trạng thái"],
            ["reviewStatus", "Duyệt"], ["deliveryStatus", "Giao hàng"], ["count", "Số lượng"], ["value", "Tổng giá trị"]
          ],
          emptyText: "Không có đơn hàng trong khoảng lọc."
        });
        $("#btn-rep-load")?.addEventListener("click", () => {
          if (!readDateFilters()) return;
          view.filters.orderType = $("#rep-otype")?.value || "";
          loadReport();
        });
      } else if (tab === "leads") {
        const data = await api("/api/dms/reports/leads", { signal });
        if (!loadTicket.isCurrent()) return;
        region.innerHTML = `<div class="stats-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
          ${statCardsHtml([
            { label: "Tổng lead", val: String(data?.total ?? 0) },
            { label: "Đã chuyển đổi điểm bán", val: String(data?.converted ?? 0), note: `${t("Tỷ lệ")}: ${data?.conversionRatePercent ?? 0}%` },
            { label: "Thất bại", val: String(data?.lost ?? 0) },
            { label: "Thiếu ngày sinh", val: String(data?.missingBirthDate ?? 0) }
          ])}
        </div><div id="lead-dept-table"></div>`;
        renderDataTable($("#lead-dept-table"), {
          tableKey: "sales-report-leads",
          rows: normalizeArray(data?.byDepartment || []),
          disableSearch: true,
          columns: [["department", "Phòng ban nguồn"], ["count", "Số lead"], ["converted", "Đã chuyển đổi"]],
          emptyText: "Chưa có lead nào."
        });
      } else if (tab === "birthdays") {
        const [data, channelConfig] = await Promise.all([
          api("/api/dms/reports/birthdays", { signal }),
          fetchChannelConfig(signal)
        ]);
        if (!loadTicket.isCurrent()) return;
        renderDataTable(region, {
          tableKey: "sales-report-birthdays",
          rows: normalizeArray(data?.upcoming || []),
          columns: filterChannelColumns([
            ["code", "Mã điểm bán"], ["name", "Tên điểm bán"], ["channel", "Kênh"],
            ["phone", "Số điện thoại"], ["representativeBirthDate", "Ngày sinh đại diện"]
          ], channelConfig),
          emptyText: "Không có sinh nhật người đại diện điểm bán trong 7 ngày tới."
        });
      }
    } catch (error) {
      if (!loadTicket.isCurrent()) return;
      showLoadError(region, error, loadReport);
    }
  }

  await loadReport();
}
