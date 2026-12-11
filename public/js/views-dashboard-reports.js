import {
  $, api, beginViewLoad, isViewActive, escapeHtml, formatValue, getActiveCompany, getDefaultCurrencyCode, getValue, hasPermission, isGroupContext, normalizeArray,
  state, getCurrentWeekRange, isValidDateRange, diffDays, formatDateDisplay, formatDateInput, isMtEmployee, statusBadge, toast
} from "./core.js";
import { t } from "./i18n.js";
import { DMS_ROLE_OPTIONS, pageHeading, setBreadcrumbs, renderTabs, loadingPanel } from "./pages-config.js";
import { openThemeStudioModal, renderCompanyLogoBox } from "./theme.js";
import { renderDataTable, selectOptionsHtml, staticOptionsHtml } from "./ui-table.js";
import { bindDataTransferToolbar, dataTransferButtonsHtml } from "./data-transfer.js";

export async function renderDashboard(content) {
  setBreadcrumbs("Tổng quan");
  const week = getCurrentWeekRange();
  state.dashboardFrom = state.dashboardFrom || week.from;
  state.dashboardTo = state.dashboardTo || week.to;

  content.innerHTML = `
    ${pageHeading(
      "Tổng quan điều hành",
      "Theo dõi vận hành Sell-in, Sell-out, mạng lưới phân phối và độ phủ thị trường theo thời gian thực.",
      `<span class="hero-channel-pill" id="dash-period-pill">Kỳ doanh số: Đang tải...</span>
       <button class="button" id="btn-hero-studio" type="button">🎨 Giao diện &amp; logo</button>`
    )}

    <div class="panel dashboard-filter-panel">
      <div class="toolbar-left">
        <div class="quick-range-chips" role="group" aria-label="Chọn nhanh thời gian">
          ${[["today", "Hôm nay"], ["week", "Tuần này"], ["7", "7 ngày"], ["30", "30 ngày"], ["month", "Tháng này"]].map(([val, lbl]) =>
            `<button type="button" class="range-chip ${state.dashboardRange === val ? "active" : ""}" data-range-chip="${val}">${escapeHtml(t(lbl))}</button>`
          ).join("")}
        </div>
        <label class="field">Từ ngày<input id="dashboard-from" class="filter-control" type="date" value="${escapeHtml(state.dashboardFrom)}"></label>
        <label class="field">Đến ngày<input id="dashboard-to" class="filter-control" type="date" value="${escapeHtml(state.dashboardTo)}"></label>
        <button class="button button-primary" id="btn-apply-dashboard" type="button">Áp dụng</button>
      </div>
    </div>

    <div class="bento-kpi-grid" id="dashboard-stats">${[0, 1, 2, 3, 4].map((idx) => `<div class="stat-card ${idx === 0 ? "bento-featured" : ""}"><div class="skeleton" style="height:13px;width:62%"></div><div class="skeleton" style="height:27px;width:48%;margin-top:18px"></div><div class="skeleton" style="height:10px;width:72%;margin-top:8px"></div></div>`).join("")}</div>

    <div class="dashboard-grid">
      <section class="panel bento-chart-panel">
        <div class="panel-header">
          <div>
            <h2>Diễn biến doanh số GT theo ngày</h2>
            <div id="dashboard-chart-period" class="panel-subtitle"></div>
          </div>
          <div class="chart-legend">
            <span class="legend-key"><span class="legend-dot"></span> Sell-out (GT)</span>
            <span class="legend-key"><span class="legend-dot alt"></span> Sell-in (GT)</span>
          </div>
        </div>
        <div id="dashboard-chart" class="chart-area"><div class="loading-state">Đang tải báo cáo...</div></div>
      </section>

      <section class="panel bento-side-panel">
        <div class="panel-header">
          <div>
            <h2>Phân bổ kênh &amp; tác vụ cần xử lý</h2>
            <div class="panel-subtitle">Truy cập nhanh theo luồng công việc</div>
          </div>
        </div>
        <div class="channel-split-box" id="dash-channel-split">
          <div class="channel-split-labels">
            <span>Kênh GT: <strong id="dash-gt-count">0</strong></span>
            <span>Kênh MT: <strong id="dash-mt-count">0</strong></span>
          </div>
          <div class="channel-progress-track">
            <div class="channel-progress-gt" id="dash-gt-bar" style="width:50%"></div>
          </div>
        </div>
        <div class="quick-list bento-alerts-list">
          <button class="quick-item" data-page="approvals" type="button"><span class="quick-icon">✓</span><span class="quick-copy"><strong>Phê duyệt DOA chờ xử lý</strong><small>Outlet, lead, tuyến, lịch công tác</small></span><span class="quick-count" id="dash-pending-approvals">—</span></button>
          <button class="quick-item" data-page="sellout" type="button"><span class="quick-icon">▤</span><span class="quick-copy"><strong>Đơn sell-out chờ xác nhận</strong><small id="dash-autocancel-rule">Tự hủy theo cấu hình công ty</small></span><span class="quick-count" id="dash-open-sellout">—</span></button>
          <button class="quick-item quick-item-alert" data-page="sellout" type="button"><span class="quick-icon">⏱</span><span class="quick-copy"><strong>Cảnh báo: đơn quá hạn tự hủy (30 ngày)</strong><small id="dash-cutoff-rule">Kỳ doanh số &amp; mốc chốt</small></span><span class="quick-count" id="dash-expired-cancelled">0</span></button>
          <button class="quick-item" data-page="outlets" type="button"><span class="quick-icon">⌂</span><span class="quick-copy"><strong>Điểm bán hoạt động (GT / MT)</strong><small id="dash-outlet-split">Đang tải...</small></span><span class="quick-count" id="dash-active-outlets">—</span></button>
          <button class="quick-item" data-page="visits" type="button"><span class="quick-icon">⚑</span><span class="quick-copy"><strong>Lượt viếng thăm 30 ngày</strong><small>GT &amp; MT</small></span><span class="quick-count" id="dash-visits-30d">—</span></button>
        </div>
      </section>
    </div>`;

  $("#btn-hero-studio")?.addEventListener("click", () => openThemeStudioModal());
  content.querySelectorAll("[data-range-chip]").forEach((chip) => {
    chip.addEventListener("click", () => {
      applyDashboardPreset(chip.dataset.rangeChip);
      content.querySelectorAll("[data-range-chip]").forEach((c) => c.classList.toggle("active", c === chip));
      loadDashboardData(content);
    });
  });
  const clearActiveChip = () => content.querySelectorAll("[data-range-chip]").forEach((c) => c.classList.remove("active"));
  $("#dashboard-from").addEventListener("change", () => { state.dashboardRange = "custom"; clearActiveChip(); });
  $("#dashboard-to").addEventListener("change", () => { state.dashboardRange = "custom"; clearActiveChip(); });
  $("#btn-apply-dashboard").addEventListener("click", () => {
    const from = $("#dashboard-from").value;
    const to = $("#dashboard-to").value;
    if (!isValidDateRange(from, to, 366)) {
      toast("Khoảng thời gian không hợp lệ (tối đa 366 ngày).", "error");
      return;
    }
    state.dashboardRange = "custom";
    state.dashboardFrom = from;
    state.dashboardTo = to;
    loadDashboardData(content);
  });

  await loadDashboardData(content);
}

async function loadDashboardData(content) {
  const loadTicket = beginViewLoad(content, "loadDashboardData");
  const from = state.dashboardFrom;
  const to = state.dashboardTo;
  if (!isValidDateRange(from, to, 366)) {
    $("#dashboard-chart").innerHTML = `<div class="error-state">Khoảng thời gian không hợp lệ (tối đa 366 ngày).</div>`;
    return;
  }
  const paramsFrom = new Date(`${from}T00:00:00+07:00`).toISOString();
  const paramsTo = new Date(`${to}T23:59:59.999+07:00`).toISOString();
  $("#dashboard-chart-period").textContent = `Từ ${formatDateDisplay(from)} đến ${formatDateDisplay(to)}`;

  const canViewReports = hasPermission("reports", "view");
  const canViewApprovals = hasPermission("approvals", "view");
  const canViewOrders = !isMtEmployee() && hasPermission("orders", "view");
  if (!canViewReports) {
    const [sellIn, sellOut] = await Promise.all([
      canViewOrders ? fetchAllFilteredOrders("SellIn", paramsFrom, paramsTo).catch(() => []) : Promise.resolve([]),
      canViewOrders ? fetchAllFilteredOrders("SellOut", paramsFrom, paramsTo).catch(() => []) : Promise.resolve([])
    ]);
    if (!loadTicket.isCurrent()) return;
    const sellInValue = sellIn.reduce((s, o) => s + Number(getValue(o, "total") || 0), 0);
    const sellOutValue = sellOut.reduce((s, o) => s + Number(getValue(o, "total") || 0), 0);
    if ($("#dash-period-pill")) $("#dash-period-pill").textContent = t("Không gian làm việc theo phân quyền");
    $("#dashboard-stats").innerHTML = `
      <article class="stat-card bento-featured"><div class="stat-top"><span>${escapeHtml(t("Chế độ phân quyền"))}</span></div><div class="stat-number" style="font-size:18px">${escapeHtml(t("Đã đăng nhập Web Portal"))}</div><div class="stat-note">${escapeHtml(t("Chọn các chức năng được cấp quyền ở thanh menu bên trái."))}</div></article>
      ${canViewOrders ? `<article class="stat-card"><div class="stat-top"><span>${escapeHtml(t("Doanh số sell-out"))}</span></div><div class="stat-number">${escapeHtml(formatValue(sellOutValue, "total", getDefaultCurrencyCode()))}</div></article><article class="stat-card"><div class="stat-top"><span>${escapeHtml(t("Giá trị sell-in"))}</span></div><div class="stat-number">${escapeHtml(formatValue(sellInValue, "total", getDefaultCurrencyCode()))}</div></article>` : ""}`;
    if (canViewOrders) renderSalesChart($("#dashboard-chart"), { from, to, sellIn, sellOut });
    else $("#dashboard-chart").innerHTML = `<div class="empty-state"><strong>${escapeHtml(t("Biểu đồ doanh số"))}</strong>${escapeHtml(t("Tài khoản hiện tại không được phân quyền xem báo cáo tổng hợp."))}</div>`;
    return;
  }

  try {
    const [overview, pendingApprovals, sellIn, sellOut] = await Promise.all([
      api("/api/dms/reports/overview", { signal: loadTicket.signal }),
      canViewApprovals ? api("/api/approvals/requests?status=Pending", { signal: loadTicket.signal }).catch(() => []) : Promise.resolve([]),
      canViewOrders ? fetchAllFilteredOrders("SellIn", paramsFrom, paramsTo) : Promise.resolve([]),
      canViewOrders ? fetchAllFilteredOrders("SellOut", paramsFrom, paramsTo) : Promise.resolve([])
    ]);
    if (!loadTicket.isCurrent()) return;

    const sellInValue = sellIn.reduce((s, o) => s + Number(getValue(o, "total") || 0), 0);
    const sellOutValue = sellOut.reduce((s, o) => s + Number(getValue(o, "total") || 0), 0);
    const sellOut30d = Number(overview.sellOutValue30Days || 0);
    const ratio = sellOut30d > 0 ? Math.min(100, Math.round((sellOutValue / sellOut30d) * 100)) : 0;

    const gtOutlets = Number(overview.activeGtOutlets ?? 0);
    const mtOutlets = Number(overview.activeMtOutlets ?? 0);
    const totalOutlets = Math.max(1, gtOutlets + mtOutlets);
    const gtPct = Math.round((gtOutlets / totalOutlets) * 100);
    if ($("#dash-gt-count")) $("#dash-gt-count").textContent = String(gtOutlets);
    if ($("#dash-mt-count")) $("#dash-mt-count").textContent = String(mtOutlets);
    if ($("#dash-gt-bar")) $("#dash-gt-bar").style.width = `${gtOutlets + mtOutlets === 0 ? 50 : gtPct}%`;

    const cards = [
      {
        featured: true,
        label: "Doanh số sell-out",
        val: formatValue(sellOutValue, "total", getDefaultCurrencyCode()),
        icon: "▤",
        color: "orange",
        note: ""
      },
      {
        label: "Giá trị sell-in",
        val: formatValue(sellInValue, "total", getDefaultCurrencyCode()),
        icon: "▧",
        color: "green",
        note: ""
      },
      {
        label: "Mạng lưới NPP & chuỗi",
        val: `${overview.distributors ?? 0} / ${overview.chains ?? 0}`,
        icon: "◎",
        color: "",
        note: ""
      },
      {
        label: "Đội ngũ thị trường",
        val: String(overview.activeFieldSales ?? 0),
        icon: "♙",
        color: "",
        note: ""
      },
      {
        label: `Doanh số kỳ ${overview.currentSalesPeriod || "hiện tại"}`,
        val: formatValue(Number(overview.currentPeriodSellOutValue ?? sellOut30d), "total", getDefaultCurrencyCode()),
        icon: "▥",
        color: "pink",
        note: ""
      }
    ];

    const autoHours = Number(overview.sellOutAutoCancelHours ?? 48);
    const cutoffDay = Number(overview.salesPeriodCutoffDay ?? 0);
    const cutoffHour = Number(overview.salesPeriodCutoffHour ?? 24);
    const expiredCount = Number(overview.expiredCancelledOrders ?? 0);
    if ($("#dash-period-pill")) {
      $("#dash-period-pill").textContent = t(`Kỳ ${overview.currentSalesPeriod || "—"} · Chốt ${cutoffDay > 0 ? `ngày ${cutoffDay}` : "cuối tháng"} lúc ${cutoffHour}h`);
    }
    if ($("#dash-autocancel-rule")) {
      $("#dash-autocancel-rule").textContent = autoHours > 0
        ? t(`Tự động hủy nếu quá ${autoHours}h chưa xác nhận`)
        : t("Đang tắt tự hủy quá hạn");
    }
    if ($("#dash-cutoff-rule")) {
      $("#dash-cutoff-rule").textContent = t(`Quá ${cutoffDay > 0 ? `ngày ${cutoffDay}` : "cuối tháng"} (${cutoffHour}h) chuyển kỳ sau`);
    }

    $("#dashboard-stats").innerHTML = cards.map((c) => `
      <article class="stat-card ${c.featured ? "bento-featured" : ""}">
        <div class="stat-top"><span>${escapeHtml(t(c.label))}</span><span class="stat-icon ${c.color}">${c.icon}</span></div>
        <div class="stat-number">${escapeHtml(c.val)}</div>
        ${c.note ? `<div class="stat-note">${escapeHtml(c.note)}</div>` : ""}
      </article>
    `).join("");

    $("#dash-pending-approvals").textContent = String(normalizeArray(pendingApprovals).length);
    $("#dash-open-sellout").textContent = String(overview.openSellOutOrders ?? 0);
    if ($("#dash-expired-cancelled")) {
      const expEl = $("#dash-expired-cancelled");
      expEl.textContent = String(expiredCount);
      expEl.closest(".quick-item")?.classList.toggle("is-warning", expiredCount > 0);
    }
    $("#dash-active-outlets").textContent = String(overview.activeOutlets ?? 0);
    $("#dash-outlet-split").textContent = `GT: ${gtOutlets} · MT: ${mtOutlets}`;
    $("#dash-visits-30d").textContent = String(overview.fieldVisits30Days ?? 0);

    if (isMtEmployee()) {
      $("#dashboard-chart").innerHTML = `<div class="empty-state"><strong>Tài khoản kênh MT</strong>Kênh MT không phát sinh đơn hàng Sell-in / Sell-out.</div>`;
    } else {
      renderSalesChart($("#dashboard-chart"), { from, to, sellIn, sellOut });
    }
  } catch (error) {
    if (!loadTicket.isCurrent()) return;
    $("#dashboard-stats").innerHTML = `<div class="error-state" style="grid-column:1/-1">${escapeHtml(error.message)}</div>`;
    $("#dashboard-chart").innerHTML = `<div class="error-state">${escapeHtml(error.message)}</div>`;
  }
}

async function fetchAllFilteredOrders(orderType, from, to) {
  const items = [];
  for (let page = 1; page <= 20; page += 1) {
    const params = new URLSearchParams({ orderType, from, to, page: String(page), pageSize: "200" });
    const data = await api(`/api/dms/orders?${params}`);
    const pageItems = normalizeArray(data);
    items.push(...pageItems);
    if (items.length >= Number(data?.total ?? pageItems.length) || pageItems.length < 200) break;
  }
  return items;
}

function applyDashboardPreset(preset) {
  const now = new Date();
  const today = formatDateInput(now);
  if (preset === "week") {
    const week = getCurrentWeekRange();
    state.dashboardFrom = week.from;
    state.dashboardTo = week.to;
  } else if (preset === "today") {
    state.dashboardFrom = today;
    state.dashboardTo = today;
  } else if (preset === "7" || preset === "30") {
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (Number(preset) - 1));
    state.dashboardFrom = formatDateInput(from);
    state.dashboardTo = today;
  } else if (preset === "month") {
    state.dashboardFrom = formatDateInput(new Date(now.getFullYear(), now.getMonth(), 1));
    state.dashboardTo = formatDateInput(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  }
  state.dashboardRange = preset;
  $("#dashboard-from").value = state.dashboardFrom;
  $("#dashboard-to").value = state.dashboardTo;
}

function vietnamDateKey(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: state.companySettings?.timeZoneId || "Asia/Ho_Chi_Minh",
    year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(date);
  const map = {};
  parts.forEach((p) => { if (p.type !== "literal") map[p.type] = p.value; });
  return `${map.year}-${map.month}-${map.day}`;
}

function renderSalesChart(container, { from, to, sellIn, sellOut }) {
  const dayCount = diffDays(from, to) + 1;
  const sellInByDay = {};
  const sellOutByDay = {};
  for (const o of sellIn) {
    const k = vietnamDateKey(getValue(o, "createdAt"));
    if (k) sellInByDay[k] = (sellInByDay[k] || 0) + Number(getValue(o, "total") || 0);
  }
  for (const o of sellOut) {
    const k = vietnamDateKey(getValue(o, "createdAt"));
    if (k) sellOutByDay[k] = (sellOutByDay[k] || 0) + Number(getValue(o, "total") || 0);
  }
  const buckets = [];
  for (let i = 0; i < dayCount; i += 1) {
    const d = new Date(`${from}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    const key = d.toISOString().slice(0, 10);
    buckets.push({ key, sellIn: sellInByDay[key] || 0, sellOut: sellOutByDay[key] || 0 });
  }
  if (!buckets.length) {
    container.innerHTML = `<div class="empty-state"><strong>Không có dữ liệu trong khoảng lọc.</strong></div>`;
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
    const firstX = pts[0][0];
    const lastX = pts[pts.length - 1][0];
    return `${firstX},94 ${toPointsStr(pts)} ${lastX},94`;
  };
  const curCode = getDefaultCurrencyCode();
  const topLabel = rawMax > 0 ? formatValue(max, "total", curCode) : formatValue(1000, "total", curCode);
  const midLabel = rawMax > 0 ? formatValue(max * 0.5, "total", curCode) : formatValue(500, "total", curCode);
  const labelIndexes = [...new Set([0, Math.floor((buckets.length - 1) / 2), buckets.length - 1])];
  container.innerHTML = `<div class="chart-y-labels"><span>${escapeHtml(topLabel)}</span><span>${escapeHtml(midLabel)}</span><span>0</span></div><div class="chart-grid"><span></span><span></span><span></span></div><svg class="chart-svg" viewBox="0 0 100 100" preserveAspectRatio="none"><defs><linearGradient id="grad-sellout" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--accent)" stop-opacity="0.24"/><stop offset="100%" stop-color="var(--accent)" stop-opacity="0.01"/></linearGradient><linearGradient id="grad-sellin" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--chart-alt)" stop-opacity="0.18"/><stop offset="100%" stop-color="var(--chart-alt)" stop-opacity="0.01"/></linearGradient></defs><polygon points="${toAreaStr(sellOutPts)}" fill="url(#grad-sellout)"/><polygon points="${toAreaStr(sellInPts)}" fill="url(#grad-sellin)"/><polyline points="${toPointsStr(sellOutPts)}" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><polyline points="${toPointsStr(sellInPts)}" fill="none" stroke="var(--chart-alt)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg><div class="chart-x-labels">${labelIndexes.map((idx) => `<span>${escapeHtml(formatDateDisplay(buckets[idx].key))}</span>`).join("")}</div>`;
}

export async function renderAttendanceOverviewDashboard(content) {
  setBreadcrumbs("Tổng quan nhân viên");
  const today = formatDateInput(new Date());
  state.attFrom = state.attFrom || today;
  state.attTo = state.attTo || today;
  state.attRole = state.attRole || "";

  content.innerHTML = `
    ${pageHeading(
      "Dashboard tổng quan nhân viên đi làm",
      "Theo dõi chuyên cần, chấm công nội tuyến/ngoại tuyến theo vai trò & cấp bậc; dữ liệu tự động tải lại mỗi lần vào màn hình.",
      dataTransferButtonsHtml("attendance-overview", { allowImport: false })
    )}
    <div class="dashboard-filter-bar bento-filter-card" style="margin-bottom:14px">
      <div class="dashboard-filter-dates">
        <label class="date-field"><span>Từ ngày</span><input id="att-from" type="date" value="${escapeHtml(state.attFrom)}"></label>
        <label class="date-field"><span>Đến ngày</span><input id="att-to" type="date" value="${escapeHtml(state.attTo)}"></label>
        <label class="date-field"><span>Vai trò</span><select id="att-role-filter" class="filter-control">${staticOptionsHtml(DMS_ROLE_OPTIONS, state.attRole, "Tất cả vai trò")}</select></label>
        <button class="button button-primary" id="btn-att-reload" type="button">Tải lại dữ liệu</button>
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

  const loadAttendanceDashboard = async () => {
    const loadTicket = beginViewLoad(content, "loadAttendanceDashboard");
    const from = $("#att-from")?.value || today;
    const to = $("#att-to")?.value || from;
    const role = $("#att-role-filter")?.value || "";
    state.attFrom = from;
    state.attTo = to;
    state.attRole = role;

    bindDataTransferToolbar(content, "attendance-overview", {
      exportQuery: new URLSearchParams({ from, to }).toString()
    });

    const params = new URLSearchParams({ from, to });
    if (role) params.set("dmsRole", role);

    try {
      const data = await api(`/api/dms/reports/attendance-overview?${params.toString()}`, { signal: loadTicket.signal });
      if (!loadTicket.isCurrent()) return;
      const s = data.summary || {};
      const cards = [
        { featured: true, label: "Tổng nhân sự trong phạm vi", val: String(s.totalEmployees ?? 0), icon: "♙", color: "orange" },
        { label: "Đã đi làm", val: `${s.checkedInEmployees ?? 0} (${s.workingRatePercent ?? 0}%)`, icon: "✓", color: "green" },
        { label: "Chấm công đúng quy định", val: String(s.onTimeCount ?? 0), icon: "◎", color: "" },
        { label: "Chấm công ngoại tuyến", val: String(s.offlineCheckInCount ?? 0), icon: "⚑", color: "" },
        { label: "Chưa chấm công", val: String(s.absentCount ?? 0), icon: "⏱", color: "pink" }
      ];
      $("#att-dash-stats").innerHTML = cards.map((c) => `
        <article class="stat-card ${c.featured ? "bento-featured" : ""}">
          <div class="stat-top"><span>${escapeHtml(t(c.label))}</span><span class="stat-icon ${c.color}">${c.icon}</span></div>
          <div class="stat-number">${escapeHtml(c.val)}</div>
        </article>
      `).join("");

      if ($("#att-dash-scope-note")) {
        $("#att-dash-scope-note").textContent = `Phạm vi xem: ${data.roleScope || "Admin"} · Cập nhật lúc ${formatValue(data.loadedAtUtc, "createdAt")}`;
      }

      const byRole = normalizeArray(data.byRole);
      $("#att-role-breakdown").innerHTML = byRole.length
        ? byRole.map((r) => {
            const pct = r.total > 0 ? Math.round((r.checkedIn * 100) / r.total) : 0;
            return `
              <div class="detail-route-stat">
                <small>${escapeHtml(r.dmsRole || "NV")}</small>
                <strong>${r.checkedIn} / ${r.total} đi làm (${pct}%)</strong>
                <div class="channel-progress-track" style="margin-top:6px"><div class="channel-progress-gt" style="width:${pct}%"></div></div>
              </div>
            `;
          }).join("")
        : `<div class="empty-state">Chưa có dữ liệu theo vai trò.</div>`;

      renderDataTable($("#att-dash-table"), {
        tableKey: "attendance-overview-dashboard",
        rows: normalizeArray(data.items),
        columns: [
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
        ]
      });
    } catch (e) {
      if (!loadTicket.isCurrent()) return;
      $("#att-dash-table").innerHTML = `<div class="error-state">${escapeHtml(e.message)}</div>`;
    }
  };

  $("#btn-att-reload")?.addEventListener("click", loadAttendanceDashboard);
  $("#att-role-filter")?.addEventListener("change", loadAttendanceDashboard);
  await loadAttendanceDashboard();
}

export async function renderSalesReport(content) {
  setBreadcrumbs("Báo cáo quản trị");
  if (!["grid", "orders", "leads", "birthdays"].includes(state.tab)) state.tab = "grid";
  const tabs = [
    { label: "Lưới sell-out (GT)", value: "grid" },
    { label: "Tổng hợp đơn hàng", value: "orders" },
    { label: "Phễu CRM lead", value: "leads" },
    { label: "Sinh nhật outlet", value: "birthdays" }
  ];
  content.innerHTML = `${pageHeading("Báo cáo quản trị", "Phân tích doanh số GT, tổng hợp đơn hàng, tỷ lệ chuyển đổi lead và sinh nhật điểm bán.")}${renderTabs(tabs, state.tab)}<div id="report-region">${loadingPanel()}</div>`;
  const region = $("#report-region");
  const today = new Date();
  const prior = new Date(Date.now() - 29 * 86400000);
  const defaultFrom = formatDateInput(prior);
  const defaultTo = formatDateInput(today);

  try {
    if (state.tab === "grid") {
      const dists = normalizeArray(await api("/api/dms/distributors").catch(() => []));
      if (!isViewActive(content)) return;
      const from = state.filters?.from || defaultFrom;
      const to = state.filters?.to || defaultTo;
      const distributorId = state.filters?.distributorId || "";
      const params = new URLSearchParams({ from, to });
      if (distributorId) params.set("distributorId", distributorId);
      const res = await api(`/api/dms/reports/sales-out-grid?${params}`);
      if (!isViewActive(content)) return;
      const rows = normalizeArray(res.rows || res.Rows || []);
      renderDataTable(region, {
        rows,
        disableSearch: true,
        toolbarHtml: `<label class="field">Từ<input id="rep-from" class="filter-control" type="date" value="${escapeHtml(from)}"></label><label class="field">Đến<input id="rep-to" class="filter-control" type="date" value="${escapeHtml(to)}"></label><select id="rep-dist" class="filter-control">${selectOptionsHtml(dists, distributorId, "Tất cả NPP")}</select><button class="button button-primary button-small" id="btn-rep-load" type="button">Lọc</button>`,
        columns: [
          ["date", "Ngày"], ["employeeName", "Nhân sự"], ["role", "Vai trò"],
          ["orderCount", "Số đơn"], ["orderedValue", "Giá trị đặt"],
          ["deliveredValue", "Giá trị giao"], ["outstandingValue", "Còn lại"]
        ]
      });
      $("#btn-rep-load").addEventListener("click", () => {
        state.filters = { from: $("#rep-from").value, to: $("#rep-to").value, distributorId: $("#rep-dist").value };
        renderSalesReport(content);
      });
    } else if (state.tab === "orders") {
      const from = state.filters?.from || defaultFrom;
      const to = state.filters?.to || defaultTo;
      const orderType = state.filters?.orderType || "";
      const params = new URLSearchParams({
        from: new Date(`${from}T00:00:00Z`).toISOString(),
        to: new Date(`${to}T23:59:59Z`).toISOString()
      });
      if (orderType) params.set("orderType", orderType);
      const res = await api(`/api/dms/reports/orders?${params}`);
      if (!isViewActive(content)) return;
      const rows = normalizeArray(res.groups || res.Groups || []);
      renderDataTable(region, {
        rows,
        disableSearch: true,
        toolbarHtml: `<label class="field">Từ<input id="rep-from" class="filter-control" type="date" value="${escapeHtml(from)}"></label><label class="field">Đến<input id="rep-to" class="filter-control" type="date" value="${escapeHtml(to)}"></label><select id="rep-otype" class="filter-control"><option value="">Tất cả loại đơn</option><option value="SellOut" ${orderType === "SellOut" ? "selected" : ""}>Đơn bán (sell-out)</option><option value="SellIn" ${orderType === "SellIn" ? "selected" : ""}>Đơn nhập (sell-in)</option></select><button class="button button-primary button-small" id="btn-rep-load" type="button">Lọc</button>`,
        columns: [
          ["distributorName", "Nhà phân phối"], ["orderType", "Loại đơn", (r) => escapeHtml(t(r.orderType === "SellIn" ? "Đơn nhập (sell-in)" : r.orderType === "SellOut" ? "Đơn bán (sell-out)" : (r.orderType || "—")))], ["orderStatus", "Trạng thái"],
          ["reviewStatus", "Duyệt"], ["deliveryStatus", "Giao hàng"], ["count", "Số lượng"], ["value", "Tổng giá trị"]
        ]
      });
      $("#btn-rep-load").addEventListener("click", () => {
        state.filters = { from: $("#rep-from").value, to: $("#rep-to").value, orderType: $("#rep-otype").value };
        renderSalesReport(content);
      });
    } else if (state.tab === "leads") {
      const data = await api("/api/dms/reports/leads");
      if (!isViewActive(content)) return;
      const depts = normalizeArray(data.byDepartment || []);
      region.innerHTML = `<div class="stats-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
        <article class="stat-card"><div class="stat-top"><span>Tổng lead</span></div><div class="stat-number">${data.total ?? 0}</div></article>
        <article class="stat-card"><div class="stat-top"><span>Đã chuyển đổi outlet</span></div><div class="stat-number">${data.converted ?? 0}</div><div class="stat-note">Tỷ lệ: ${data.conversionRatePercent ?? 0}%</div></article>
        <article class="stat-card"><div class="stat-top"><span>Thất bại (lost)</span></div><div class="stat-number">${data.lost ?? 0}</div></article>
        <article class="stat-card"><div class="stat-top"><span>Thiếu ngày sinh</span></div><div class="stat-number">${data.missingBirthDate ?? 0}</div></article>
      </div><div id="lead-dept-table"></div>`;
      renderDataTable($("#lead-dept-table"), {
        rows: depts,
        disableSearch: true,
        columns: [["department", "Phòng ban nguồn"], ["count", "Số lead"], ["converted", "Đã chuyển đổi"]]
      });
    } else if (state.tab === "birthdays") {
      const data = await api("/api/dms/reports/birthdays");
      if (!isViewActive(content)) return;
      const upcoming = normalizeArray(data.upcoming || []);
      renderDataTable(region, {
        rows: upcoming,
        columns: [
          ["code", "Mã outlet"], ["name", "Tên điểm bán"], ["channel", "Kênh"],
          ["phone", "Số điện thoại"], ["representativeBirthDate", "Ngày sinh đại diện"]
        ],
        emptyText: "Không có sinh nhật người đại diện outlet trong 7 ngày tới."
      });
    }
  } catch (error) {
    if (!isViewActive(content)) return;
    region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(error.message)}<br><button class="button" data-action="retry">Thử lại</button></div></div>`;
  }
}
