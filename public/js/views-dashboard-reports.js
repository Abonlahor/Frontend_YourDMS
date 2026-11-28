import {
  $, api, escapeHtml, formatValue, getActiveCompany, getDefaultCurrencyCode, getValue, isGroupContext, normalizeArray,
  state, getCurrentWeekRange, isValidDateRange, diffDays, formatDateDisplay, formatDateInput, isMtEmployee
} from "./core.js";
import { t } from "./i18n.js";
import { pageHeading, setBreadcrumbs, renderTabs, loadingPanel } from "./pages-config.js";
import { openThemeStudioModal, renderCompanyLogoBox } from "./theme.js";
import { renderDataTable, selectOptionsHtml } from "./ui-table.js";

export async function renderDashboard(content) {
  setBreadcrumbs("Tổng quan");
  const week = getCurrentWeekRange();
  state.dashboardFrom = state.dashboardFrom || week.from;
  state.dashboardTo = state.dashboardTo || week.to;

  const groupMode = isGroupContext();
  const activeEntity = getActiveCompany();
  const childCount = groupMode
    ? state.companies.filter((c) => String(c.companyGroupId) === String(state.groupId)).length
    : 0;
  const scopeLabel = groupMode
    ? `Hợp nhất toàn tập đoàn · ${childCount} công ty con`
    : activeEntity?.companyGroupId
      ? `Công ty thành viên (${activeEntity?.code || ""}) · Dữ liệu cách ly`
      : `Công ty độc lập (${activeEntity?.code || "DEFAULT"})`;

  content.innerHTML = `
    <section class="hero-identity-card">
      <div class="hero-identity-left">
        ${renderCompanyLogoBox(activeEntity, "xl", "hero-logo-shadow", groupMode)}
        <div class="hero-identity-copy">
          <div class="hero-badges">
            <span class="hero-scope-pill ${groupMode ? "is-group" : ""}">${escapeHtml(scopeLabel)}</span>
            <span class="hero-channel-pill" id="dash-period-pill">Kỳ doanh số: Đang tải...</span>
            <span class="hero-channel-pill">Bento Executive · GT &amp; MT</span>
          </div>
          <h1>${escapeHtml(activeEntity?.name || t("Không gian quản trị phân phối"))}</h1>
          <p>${escapeHtml(groupMode
            ? "Đang tổng hợp số liệu từ các công ty con trực thuộc tập đoàn."
            : "Theo dõi vận hành Sell-in, Sell-out, mạng lưới phân phối và độ phủ thị trường theo thời gian thực.")}</p>
        </div>
      </div>
      <div class="hero-identity-actions">
        <button class="button" id="btn-hero-studio" type="button">🎨 Giao diện &amp; logo</button>
        <button class="button button-primary" data-page="sales-report" type="button">▤ Báo cáo chi tiết</button>
      </div>
    </section>

    <div class="panel dashboard-filter-panel">
      <div class="toolbar-left">
        <div class="quick-range-chips" role="group" aria-label="Chọn nhanh thời gian">
          ${[["today", "Hôm nay"], ["week", "Tuần này"], ["7", "7 ngày"], ["30", "30 ngày"], ["month", "Tháng này"]].map(([val, lbl]) =>
            `<button type="button" class="range-chip ${state.dashboardRange === val ? "active" : ""}" data-range-chip="${val}">${escapeHtml(t(lbl))}</button>`
          ).join("")}
        </div>
        <select id="dashboard-range" class="filter-control" aria-label="Khoảng thời gian">
          <option value="week" ${state.dashboardRange === "week" ? "selected" : ""}>Tuần hiện tại (thứ 2 - chủ nhật)</option>
          <option value="today" ${state.dashboardRange === "today" ? "selected" : ""}>Hôm nay</option>
          <option value="7" ${state.dashboardRange === "7" ? "selected" : ""}>7 ngày gần nhất</option>
          <option value="30" ${state.dashboardRange === "30" ? "selected" : ""}>30 ngày gần nhất</option>
          <option value="month" ${state.dashboardRange === "month" ? "selected" : ""}>Tháng hiện tại</option>
          <option value="custom" ${state.dashboardRange === "custom" ? "selected" : ""}>Tùy chọn</option>
        </select>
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
      loadDashboardData();
    });
  });
  $("#dashboard-range").addEventListener("change", (event) => {
    applyDashboardPreset(event.target.value);
    content.querySelectorAll("[data-range-chip]").forEach((c) => c.classList.toggle("active", c.dataset.rangeChip === event.target.value));
    if (event.target.value !== "custom") loadDashboardData();
  });
  $("#dashboard-from").addEventListener("change", () => { state.dashboardRange = "custom"; $("#dashboard-range").value = "custom"; });
  $("#dashboard-to").addEventListener("change", () => { state.dashboardRange = "custom"; $("#dashboard-range").value = "custom"; });
  $("#btn-apply-dashboard").addEventListener("click", () => {
    const from = $("#dashboard-from").value;
    const to = $("#dashboard-to").value;
    if (!isValidDateRange(from, to, 366)) return;
    state.dashboardRange = "custom";
    state.dashboardFrom = from;
    state.dashboardTo = to;
    loadDashboardData();
  });

  await loadDashboardData();
}

async function loadDashboardData() {
  const from = state.dashboardFrom;
  const to = state.dashboardTo;
  if (!isValidDateRange(from, to, 366)) {
    $("#dashboard-chart").innerHTML = `<div class="error-state">Khoảng thời gian không hợp lệ (tối đa 366 ngày).</div>`;
    return;
  }
  const paramsFrom = new Date(`${from}T00:00:00+07:00`).toISOString();
  const paramsTo = new Date(`${to}T23:59:59.999+07:00`).toISOString();
  $("#dashboard-chart-period").textContent = `Từ ${formatDateDisplay(from)} đến ${formatDateDisplay(to)}`;

  try {
    const [overview, pendingApprovals, sellIn, sellOut] = await Promise.all([
      api("/api/dms/reports/overview"),
      api("/api/approvals/requests?status=Pending").catch(() => []),
      isMtEmployee() ? Promise.resolve([]) : fetchAllFilteredOrders("SellIn", paramsFrom, paramsTo),
      isMtEmployee() ? Promise.resolve([]) : fetchAllFilteredOrders("SellOut", paramsFrom, paramsTo)
    ]);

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
        label: "Doanh số sell-out (kỳ lọc)",
        val: formatValue(sellOutValue, "total", getDefaultCurrencyCode()),
        icon: "▤",
        color: "orange",
        note: t(`${sellOut.length} đơn GT trong kỳ · Chiếm ${ratio}% mức 30 ngày`),
        progress: ratio
      },
      {
        label: "Giá trị sell-in (kỳ lọc)",
        val: formatValue(sellInValue, "total", getDefaultCurrencyCode()),
        icon: "▧",
        color: "green",
        note: t(`${sellIn.length} đơn nhập NPP`)
      },
      {
        label: "Mạng lưới NPP & Chuỗi",
        val: `${overview.distributors ?? 0} / ${overview.chains ?? 0}`,
        icon: "◎",
        color: "",
        note: "NPP GT / Chuỗi bán lẻ MT"
      },
      {
        label: "Đội ngũ thị trường",
        val: String(overview.activeFieldSales ?? 0),
        icon: "♙",
        color: "",
        note: t(`${overview.pendingDmsReview ?? 0} đơn chờ NPP duyệt`)
      },
      {
        label: `Doanh số kỳ ${overview.currentSalesPeriod || "hiện tại"}`,
        val: formatValue(Number(overview.currentPeriodSellOutValue ?? sellOut30d), "total", getDefaultCurrencyCode()),
        icon: "▥",
        color: "pink",
        note: t(`${overview.openSellOutOrders ?? 0} đơn mở · Chốt ngày ${overview.salesPeriodCutoffDay > 0 ? overview.salesPeriodCutoffDay : "cuối tháng"} (${overview.salesPeriodCutoffHour ?? 24}h)`)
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
        ${c.featured ? `<div class="stat-progress-track"><div class="stat-progress-fill" style="width:${c.progress}%"></div></div>` : ""}
        <div class="stat-note">${escapeHtml(c.note)}</div>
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
  const max = Math.max(1, ...buckets.map((b) => Math.max(b.sellIn, b.sellOut)));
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
  const labelIndexes = [...new Set([0, Math.floor((buckets.length - 1) / 2), buckets.length - 1])];
  container.innerHTML = `<div class="chart-y-labels"><span>${escapeHtml(formatValue(max, "total", getDefaultCurrencyCode()))}</span><span>${escapeHtml(formatValue(max * 0.5, "total", getDefaultCurrencyCode()))}</span><span>0</span></div><div class="chart-grid"><span></span><span></span><span></span></div><svg class="chart-svg" viewBox="0 0 100 100" preserveAspectRatio="none"><defs><linearGradient id="grad-sellout" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--accent)" stop-opacity="0.24"/><stop offset="100%" stop-color="var(--accent)" stop-opacity="0.01"/></linearGradient><linearGradient id="grad-sellin" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--chart-alt)" stop-opacity="0.18"/><stop offset="100%" stop-color="var(--chart-alt)" stop-opacity="0.01"/></linearGradient></defs><polygon points="${toAreaStr(sellOutPts)}" fill="url(#grad-sellout)"/><polygon points="${toAreaStr(sellInPts)}" fill="url(#grad-sellin)"/><polyline points="${toPointsStr(sellOutPts)}" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><polyline points="${toPointsStr(sellInPts)}" fill="none" stroke="var(--chart-alt)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg><div class="chart-x-labels">${labelIndexes.map((idx) => `<span>${escapeHtml(formatDateDisplay(buckets[idx].key))}</span>`).join("")}</div>`;
}

export async function renderSalesReport(content) {
  setBreadcrumbs("Báo cáo & bản đồ");
  if (!["grid", "orders", "leads", "birthdays", "maps"].includes(state.tab)) state.tab = "grid";
  const tabs = [
    { label: "Lưới sell-out (GT)", value: "grid" },
    { label: "Tổng hợp đơn hàng", value: "orders" },
    { label: "Phễu CRM lead", value: "leads" },
    { label: "Sinh nhật outlet", value: "birthdays" },
    { label: "Bản đồ GPS", value: "maps" }
  ];
  content.innerHTML = `${pageHeading("Báo cáo quản trị & bản đồ GPS", "Phân tích doanh số GT, tỷ lệ chuyển đổi lead, sinh nhật điểm bán và tọa độ GPS.")}${renderTabs(tabs, state.tab)}<div id="report-region">${loadingPanel()}</div>`;
  const region = $("#report-region");
  const today = new Date();
  const prior = new Date(Date.now() - 29 * 86400000);
  const defaultFrom = formatDateInput(prior);
  const defaultTo = formatDateInput(today);

  try {
    if (state.tab === "grid") {
      const dists = normalizeArray(await api("/api/dms/distributors").catch(() => []));
      const from = state.filters?.from || defaultFrom;
      const to = state.filters?.to || defaultTo;
      const distributorId = state.filters?.distributorId || "";
      const params = new URLSearchParams({ from, to });
      if (distributorId) params.set("distributorId", distributorId);
      const res = await api(`/api/dms/reports/sales-out-grid?${params}`);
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
      const rows = normalizeArray(res.groups || res.Groups || []);
      renderDataTable(region, {
        rows,
        disableSearch: true,
        toolbarHtml: `<label class="field">Từ<input id="rep-from" class="filter-control" type="date" value="${escapeHtml(from)}"></label><label class="field">Đến<input id="rep-to" class="filter-control" type="date" value="${escapeHtml(to)}"></label><select id="rep-otype" class="filter-control"><option value="">Tất cả loại đơn</option><option value="SellOut" ${orderType === "SellOut" ? "selected" : ""}>SellOut</option><option value="SellIn" ${orderType === "SellIn" ? "selected" : ""}>SellIn</option></select><button class="button button-primary button-small" id="btn-rep-load" type="button">Lọc</button>`,
        columns: [
          ["distributorName", "Nhà phân phối"], ["orderType", "Loại đơn"], ["orderStatus", "Trạng thái"],
          ["reviewStatus", "Duyệt"], ["deliveryStatus", "Giao hàng"], ["count", "Số lượng"], ["value", "Tổng giá trị"]
        ]
      });
      $("#btn-rep-load").addEventListener("click", () => {
        state.filters = { from: $("#rep-from").value, to: $("#rep-to").value, orderType: $("#rep-otype").value };
        renderSalesReport(content);
      });
    } else if (state.tab === "leads") {
      const data = await api("/api/dms/reports/leads");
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
      const upcoming = normalizeArray(data.upcoming || []);
      renderDataTable(region, {
        rows: upcoming,
        columns: [
          ["code", "Mã outlet"], ["name", "Tên điểm bán"], ["channel", "Kênh"],
          ["phone", "Số điện thoại"], ["representativeBirthDate", "Ngày sinh đại diện"]
        ],
        emptyText: "Không có sinh nhật người đại diện outlet trong 7 ngày tới."
      });
    } else if (state.tab === "maps") {
      const mapType = state.filters?.mapType || "visits";
      const endpoint = mapType === "attendance" ? "/api/dms/reports/maps/attendance" : mapType === "sales" ? "/api/dms/reports/maps/sales" : "/api/dms/reports/maps/visits";
      const res = await api(endpoint);
      const points = mapType === "sales" ? normalizeArray(res.points || []) : normalizeArray(res);
      region.innerHTML = `<div class="table-panel"><div class="table-toolbar"><div class="toolbar-left">
        <select id="map-type" class="filter-control">
          <option value="visits" ${mapType === "visits" ? "selected" : ""}>Bản đồ viếng thăm (GT &amp; MT)</option>
          <option value="sales" ${mapType === "sales" ? "selected" : ""}>Bản đồ doanh số điểm bán (GT)</option>
          <option value="attendance" ${mapType === "attendance" ? "selected" : ""}>Bản đồ chấm công GPS</option>
        </select></div><span class="cell-secondary">${points.length} tọa độ GPS từ API</span></div>
        <div class="map-layout"><div class="map-placeholder"><div class="map-message">Hiển thị tọa độ GPS trả về trực tiếp từ API (${escapeHtml(mapType)}).</div>${points.slice(0, 24).map((p, idx) => {
          const lat = Number(p.latitude ?? p.checkInLatitude ?? 0);
          const lng = Number(p.longitude ?? p.checkInLongitude ?? 0);
          if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return "";
          const left = 8 + ((Math.abs(lng) * 13 + idx * 17) % 82);
          const top = 8 + ((Math.abs(lat) * 17 + idx * 19) % 78);
          return `<span class="map-marker" style="left:${left}%;top:${top}%" title="${escapeHtml(p.outletName || p.name || p.eventType || "")}"><span>•</span></span>`;
        }).join("")}</div>
        <aside class="map-side"><h3>Điểm dữ liệu (${points.length})</h3>${points.slice(0, 10).map((p) =>
          `<div class="map-list-item"><strong>${escapeHtml(p.outletName || p.name || p.eventType || "Tọa độ")}</strong><small>${escapeHtml(String(p.latitude ?? p.checkInLatitude ?? "—"))}, ${escapeHtml(String(p.longitude ?? p.checkInLongitude ?? "—"))} ${p.sales ? `· ${escapeHtml(formatValue(p.sales, "sales"))}` : ""}</small></div>`
        ).join("") || `<div class="empty-state">Chưa có dữ liệu GPS.</div>`}</aside></div></div>`;
      $("#map-type").addEventListener("change", (e) => {
        state.filters = { ...state.filters, mapType: e.target.value };
        renderSalesReport(content);
      });
    }
  } catch (error) {
    region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(error.message)}<br><button class="button" data-action="retry">Thử lại</button></div></div>`;
  }
}
