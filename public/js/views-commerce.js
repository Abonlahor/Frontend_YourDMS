import {
  $, $$, api, escapeHtml, formatDateInput, formatValue, getDefaultCurrencyCode, getValue,
  isMtEmployee, makeIdempotencyKey, normalizeArray, showModal, closeModal, state, statusBadge, toast
} from "./core.js";
import { t } from "./i18n.js";
import { POSM_MATERIAL_OPTIONS, PRODUCT_CATEGORY_OPTIONS, PRODUCT_UNIT_OPTIONS, VISIT_PURPOSE_OPTIONS, pageHeading, setBreadcrumbs, renderTabs, loadingPanel } from "./pages-config.js";
import { currencyOptionsHtml, renderDataTable, selectOptionsHtml, showRecordDetailsModal, staticOptionsHtml } from "./ui-table.js";

export async function renderCommercePage(pageId, content) {
  if (pageId === "products") return renderProductsAndPrices(content);
  if (pageId === "sellin" || pageId === "sellout") return renderOrdersPage(pageId, content);
  if (pageId === "promotions") return renderPromotions(content);
  if (pageId === "inventory") return renderInventoryWorkspace(content);
  if (pageId === "visits") return renderVisitsWorkspace(content);
  if (pageId === "posm") return renderPosmPage(content);
}

// 1. PRODUCTS & DISTRIBUTOR PRICES
async function renderProductsAndPrices(content) {
  setBreadcrumbs("Sản phẩm & bảng giá");
  if (!["products", "prices"].includes(state.tab)) state.tab = "products";
  const tabs = [{ label: "Danh mục sản phẩm", value: "products" }, { label: "Bảng giá NPP (sell-in / sell-out)", value: "prices" }];
  const btn = state.tab === "products"
    ? `<button class="button button-primary" id="btn-create-prod" type="button">＋ Thêm sản phẩm</button>`
    : `<button class="button button-primary" id="btn-set-price" type="button">＋ Thiết lập bảng giá</button>`;
  const sharedNote = state.companySettings?.shareCatalogInGroup ? t(" Đang bật chia sẻ danh mục dùng chung trong tập đoàn.") : "";
  content.innerHTML = `${pageHeading("Sản phẩm & bảng giá NPP", `${t("Quản lý SKU và bảng giá hiệu lực theo NPP/loại đơn.")}${sharedNote}`, btn)}${renderTabs(tabs, state.tab)}<div id="prod-region">${loadingPanel()}</div>`;
  const region = $("#prod-region");

  if (state.tab === "products") {
    const load = async () => {
      try {
        const rows = normalizeArray(await api("/api/dms/products"));
        state.pageData = rows;
        const draw = () => renderDataTable(region, {
          rows: state.pageData, search: state.search,
          onSearch: (v, cb) => { state.search = v; draw(); cb(); },
          columns: [
            ["sku", "SKU"], ["name", "Tên sản phẩm"], ["category", "Ngành hàng"],
            ["unit", "ĐVT"], ["currency", "Tiền tệ"], ["listPrice", "Giá niêm yết"],
            ["isAvailableForSellIn", "Sell-in"], ["isAvailableForSellOut", "Sell-out"],
            ["trackLotAndExpiry", "Theo dõi lot/HSD"]
          ],
          actions: [{ id: "detail", label: "Chi tiết" }, { id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }]
        });
        draw();
      } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
    };
    function openProductForm(row = null) {
      const isEdit = Boolean(row);
      showModal(isEdit ? "Cập nhật sản phẩm" : "Thêm sản phẩm", isEdit ? "Cập nhật thông tin SKU trong danh mục công ty." : "Tạo SKU mới trong danh mục công ty.", `<form id="prod-form"><div class="form-grid">
        <label class="field">SKU *<input name="sku" value="${escapeHtml(row?.sku || "")}" ${isEdit ? "readonly" : "required"}></label>
        <label class="field">Tên sản phẩm *<input name="name" value="${escapeHtml(row?.name || "")}" required></label>
        <label class="field">Ngành hàng<select name="category">${staticOptionsHtml(PRODUCT_CATEGORY_OPTIONS, row?.category || "", "Chọn ngành hàng")}</select></label>
        <label class="field">Đơn vị tính *<select name="unit" required>${staticOptionsHtml(PRODUCT_UNIT_OPTIONS, row?.unit || "Hộp")}</select></label>
        <label class="field">Tiền tệ *<select name="currency" required>${currencyOptionsHtml(row?.currency || "")}</select></label>
        <label class="field">Giá niêm yết *<input name="listPrice" type="number" step="any" min="0" value="${escapeHtml(row?.listPrice ?? 0)}" required></label>
        <div class="field full"><div class="switch-grid">
          <label class="switch-card"><input type="checkbox" name="isAvailableForSellIn" ${row?.isAvailableForSellIn !== false ? "checked" : ""}><div><strong>Bán sell-in</strong></div></label>
          <label class="switch-card"><input type="checkbox" name="isAvailableForSellOut" ${row?.isAvailableForSellOut !== false ? "checked" : ""}><div><strong>Bán sell-out</strong></div></label>
          <label class="switch-card"><input type="checkbox" name="trackLotAndExpiry" ${row?.trackLotAndExpiry ? "checked" : ""}><div><strong>Theo dõi lot / hạn sử dụng</strong></div></label>
        </div></div>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`);
      $("#prod-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const f = ev.currentTarget;
        const body = {
          sku: row?.sku || f.sku.value, name: f.name.value, category: f.category.value || null,
          unit: f.unit.value || "unit", currency: f.currency.value || getDefaultCurrencyCode(),
          listPrice: Number(f.listPrice.value || 0),
          isAvailableForSellIn: f.isAvailableForSellIn.checked,
          isAvailableForSellOut: f.isAvailableForSellOut.checked,
          trackLotAndExpiry: f.trackLotAndExpiry.checked,
          isActive: row?.isActive !== false
        };
        try {
          await api(isEdit ? `/api/dms/products/${encodeURIComponent(row.id)}` : "/api/dms/products", { method: isEdit ? "PUT" : "POST", body });
          closeModal(); toast(isEdit ? "Đã cập nhật sản phẩm." : "Đã thêm sản phẩm.", "success"); load();
        }
        catch (e) { $("#modal-error").textContent = e.message; }
      });
    }
    $("#btn-create-prod")?.addEventListener("click", () => openProductForm());
    region.addEventListener("click", async (ev) => {
      const btnEl = ev.target.closest("[data-row-action]");
      if (!btnEl) return;
      const row = state.pageData.find((x) => String(x.id) === String(btnEl.dataset.id));
      if (btnEl.dataset.rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết sản phẩm", "DmsProduct", "", { onEdit: () => openProductForm(row) });
      if (btnEl.dataset.rowAction === "edit" && row) return openProductForm(row);
      if (btnEl.dataset.rowAction === "delete") {
        if (!confirm(t("Xóa sản phẩm này?"))) return;
        try { await api(`/api/dms/products/${encodeURIComponent(btnEl.dataset.id)}`, { method: "DELETE" }); toast("Đã xóa sản phẩm.", "success"); load(); }
        catch (e) { toast(e.message, "error"); }
      }
    });
    await load();
  } else {
    const dists = normalizeArray(await api("/api/dms/distributors").catch(() => []));
    if (!state.selectedDistributorId && dists.length) state.selectedDistributorId = dists[0].id;
    const loadPrices = async () => {
      if (!state.selectedDistributorId) {
        region.innerHTML = `<div class="panel"><div class="empty-state"><strong>Chưa có NPP</strong>Tạo NPP GT trước để thiết lập bảng giá.</div></div>`;
        return;
      }
      try {
        const rows = normalizeArray(await api(`/api/dms/prices?distributorId=${encodeURIComponent(state.selectedDistributorId)}&orderType=${encodeURIComponent(state.selectedOrderType)}`));
        state.pageData = rows;
        renderDataTable(region, {
          rows, search: state.search,
          onSearch: (v, cb) => { state.search = v; loadPrices(); cb(); },
          toolbarHtml: `<select id="pr-dist" class="filter-control">${selectOptionsHtml(dists, state.selectedDistributorId, null)}</select>
            <select id="pr-type" class="filter-control"><option value="SellOut" ${state.selectedOrderType === "SellOut" ? "selected" : ""}>SellOut</option><option value="SellIn" ${state.selectedOrderType === "SellIn" ? "selected" : ""}>SellIn</option></select>`,
          columns: [["sku", "SKU"], ["name", "Sản phẩm"], ["unit", "ĐVT"], ["orderType", "Loại đơn"], ["currency", "Tiền tệ"], ["unitPrice", "Đơn giá hiệu lực"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"]]
        });
        $("#pr-dist")?.addEventListener("change", (e) => { state.selectedDistributorId = e.target.value; loadPrices(); });
        $("#pr-type")?.addEventListener("change", (e) => { state.selectedOrderType = e.target.value; loadPrices(); });
      } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
    };

    $("#btn-set-price")?.addEventListener("click", async () => {
      const prods = normalizeArray(await api("/api/dms/products").catch(() => []));
      const nowIso = new Date().toISOString().slice(0, 16);
      showModal("Thiết lập bảng giá NPP", "Hệ thống tự lấy giá hiệu lực mới nhất khi lên đơn GT.", `<form id="price-form"><div class="form-grid">
        <label class="field">NPP *<select name="distributorId" required>${selectOptionsHtml(dists, state.selectedDistributorId, "Chọn NPP")}</select></label>
        <label class="field">Sản phẩm *<select name="productId" required>${selectOptionsHtml(prods, "", "Chọn sản phẩm", "id", (p) => `${p.name} (${p.sku} · ${p.currency || getDefaultCurrencyCode()})`)}</select></label>
        <label class="field">Loại đơn *<select name="orderType"><option value="SellOut" ${state.selectedOrderType === "SellOut" ? "selected" : ""}>SellOut</option><option value="SellIn" ${state.selectedOrderType === "SellIn" ? "selected" : ""}>SellIn</option></select></label>
        <label class="field">Tiền tệ *<select name="currency" required>${currencyOptionsHtml()}</select></label>
        <label class="field">Đơn giá *<input name="unitPrice" type="number" step="any" min="0" required></label>
        <label class="field">Hiệu lực từ *<input name="effectiveFrom" type="datetime-local" value="${nowIso}" required></label>
        <label class="field">Hiệu lực đến<input name="effectiveTo" type="datetime-local"></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu bảng giá</button></div></form>`);
      $("#price-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        const body = {
          distributorId: fd.get("distributorId"),
          productId: fd.get("productId"),
          orderType: fd.get("orderType"),
          unitPrice: Number(fd.get("unitPrice")),
          currency: fd.get("currency") || getDefaultCurrencyCode(),
          effectiveFrom: new Date(fd.get("effectiveFrom")).toISOString(),
          effectiveTo: fd.get("effectiveTo") ? new Date(fd.get("effectiveTo")).toISOString() : null
        };
        try { await api("/api/dms/prices", { method: "PUT", body }); closeModal(); toast("Đã cập nhật bảng giá.", "success"); loadPrices(); }
        catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
    await loadPrices();
  }
}

// 2. ORDERS (GT ONLY: Sell-in & Sell-out full lifecycle)
async function renderOrdersPage(pageId, content) {
  const isSellIn = pageId === "sellin";
  const orderType = isSellIn ? "SellIn" : "SellOut";
  setBreadcrumbs(isSellIn ? "Đơn sell-in" : "Đơn sell-out");
  const mtBlocked = isMtEmployee();

  content.innerHTML = `${pageHeading(
    isSellIn ? "Đơn sell-in (kênh GT)" : "Đơn sell-out (kênh GT)",
    isSellIn ? "Đơn nhập hàng vào NPP. Kênh MT không phát sinh đơn hàng." : "Đơn bán ra điểm bán GT: Draft → Sent (giữ tồn) → Duyệt (Sale) → Giao hàng nhiều đợt → Done.",
    mtBlocked ? "" : `<button class="button button-primary" id="btn-create-order" type="button">＋ ${escapeHtml(t(isSellIn ? "Tạo đơn SellIn" : "Tạo đơn SellOut"))}</button>`
  )}${mtBlocked ? `<div class="notice-inline" style="margin-bottom:14px">${escapeHtml(t("Tài khoản thuộc kênh MT: hệ thống không hỗ trợ tạo hoặc xử lý đơn sell-in / sell-out cho kênh MT."))}</div>` : ""}<div id="order-region">${loadingPanel()}</div>`;
  const region = $("#order-region");
  if (mtBlocked) {
    region.innerHTML = `<div class="table-panel"><div class="empty-state"><strong>Chức năng chỉ áp dụng cho kênh GT</strong></div></div>`;
    return;
  }

  async function load() {
    try {
      const params = new URLSearchParams({ page: String(state.pageNumber), pageSize: String(state.pageSize), orderType });
      if (state.status) params.set("orderStatus", state.status);
      const res = await api(`/api/dms/orders?${params}`);
      state.pageData = normalizeArray(res);
      state.total = Number(res?.total ?? state.pageData.length);
      const draw = () => renderDataTable(region, {
        rows: state.pageData, search: state.search, paginated: true, pageNumber: state.pageNumber, pageSize: state.pageSize, total: state.total,
        onSearch: (v, cb) => { state.search = v; draw(); cb(); },
        toolbarHtml: `<select id="ord-status" class="filter-control"><option value="">Tất cả trạng thái</option>${["Draft", "Sent", "Sale", "Done", "Cancel"].map((s) => `<option ${state.status === s ? "selected" : ""}>${s}</option>`).join("")}</select>`,
        columns: [["orderNumber", "Mã đơn"], ["createdAt", "Ngày tạo"], ["orderStatus", "Trạng thái"], ["reviewStatus", "Duyệt"], ["deliveryStatus", "Giao hàng"], ["currency", "Tiền tệ"], ["total", "Tổng tiền"]],
        actions: (r) => {
          const acts = [{ id: "detail", label: "Chi tiết" }];
          if (r.orderStatus === "Draft") {
            acts.push({ id: "edit", label: "Sửa" }, { id: "submit", label: "Gửi duyệt" }, { id: "cancel", label: "Hủy", danger: true });
          } else if (r.orderStatus === "Sent") {
            if (r.reviewStatus === "PendingReview") acts.push({ id: "review", label: "Duyệt / từ chối" });
            acts.push({ id: "cancel", label: "Hủy", danger: true });
          } else if (r.orderStatus === "Sale" && !isSellIn) {
            if (r.deliveryStatus !== "Full") acts.push({ id: "deliver", label: "Giao hàng" });
            if (r.deliveryStatus === "Full") acts.push({ id: "complete", label: "Hoàn tất" });
          }
          return acts;
        }
      });
      draw();
      $("#ord-status")?.addEventListener("change", (e) => { state.status = e.target.value; state.pageNumber = 1; load(); });
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }

  async function openOrderModal(existing = null) {
    const isEdit = Boolean(existing);
    const [dists, prods, emps, outlets] = await Promise.all([
      api("/api/dms/distributors").catch(() => []),
      api(`/api/dms/products?orderType=${orderType}`).catch(() => []),
      api("/api/dms/employees?channel=GT").catch(() => []),
      isSellIn ? Promise.resolve([]) : api("/api/dms/outlets?channel=GT&page=1&pageSize=200").catch(() => [])
    ]);
    const prodList = normalizeArray(prods);
    const seedLines = existing?.lines?.length ? existing.lines : [{ productId: prodList[0]?.id || "", quantity: 1 }];

    showModal(isEdit ? `Sửa đơn nháp ${existing.orderNumber}` : `Tạo đơn ${orderType} (GT)`, "Hỗ trợ nhiều dòng sản phẩm và chống tạo trùng bằng Idempotency-Key.", `<form id="order-form"><div class="form-grid">
      <label class="field">Nhà phân phối *<select name="distributorId" id="of-dist" required>${selectOptionsHtml(normalizeArray(dists), existing?.distributorId, "Chọn NPP")}</select></label>
      <label class="field">Tiền tệ đơn hàng *<select name="currency" id="of-currency" required>${currencyOptionsHtml(existing?.currency || "")}</select></label>
      ${!isSellIn ? `<label class="field">Điểm bán GT *<select name="outletId" id="of-outlet" required>${selectOptionsHtml(normalizeArray(outlets), existing?.outletId, "Chọn điểm bán GT")}</select></label>
      <label class="field">SR phụ trách<select name="salesRepresentativeId">${selectOptionsHtml(normalizeArray(emps).filter((e) => !e.dmsRole || e.dmsRole === "SR"), existing?.salesRepresentativeId, "Chọn SR", "id", (e) => `${e.fullName} (${e.employeeNumber})`)}</select></label>` : ""}
      <label class="field">Chiết khấu<input name="discount" type="number" step="any" min="0" value="${escapeHtml(existing?.discount ?? 0)}"></label>
      <label class="field">Thuế<input name="tax" type="number" step="any" min="0" value="${escapeHtml(existing?.tax ?? 0)}"></label>
    </div>
    <div style="margin:12px 0 6px;display:flex;justify-content:space-between;align-items:center"><strong style="font-size:12px">Danh sách sản phẩm</strong><button type="button" class="button button-small" id="btn-add-oline">＋ Thêm dòng</button></div>
    <div id="order-lines-box" class="line-items-box"></div>
    <div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu đơn nháp</button></div></form>`, true);

    const box = $("#order-lines-box");
    const addLine = (line = {}) => {
      const div = document.createElement("div");
      div.className = "line-item-row";
      div.innerHTML = `<select class="ol-prod" required>${selectOptionsHtml(prodList, line.productId, "Chọn sản phẩm", "id", (p) => `${p.name} (${p.sku}) - ${formatValue(p.listPrice, "price", p.currency)}`)}</select>
        <input class="ol-qty" type="number" step="any" min="0.01" value="${escapeHtml(line.quantity ?? 1)}" required>
        <button type="button" class="button button-small button-danger ol-del">×</button>`;
      div.querySelector(".ol-del").addEventListener("click", () => { if (box.children.length > 1) div.remove(); });
      box.appendChild(div);
    };
    seedLines.forEach(addLine);
    $("#btn-add-oline").addEventListener("click", () => addLine({ quantity: 1 }));

    $("#of-dist")?.addEventListener("change", async (e) => {
      if (isSellIn || !e.target.value) return;
      const filtered = normalizeArray(await api(`/api/dms/outlets?channel=GT&distributorId=${encodeURIComponent(e.target.value)}&page=1&pageSize=200`).catch(() => []));
      $("#of-outlet").innerHTML = selectOptionsHtml(filtered, "", "Chọn điểm bán GT");
    });

    $("#order-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      const lines = [...box.children].map((r) => ({ productId: r.querySelector(".ol-prod").value, quantity: Number(r.querySelector(".ol-qty").value) }));
      const body = {
        orderType, distributorId: fd.get("distributorId"),
        currency: fd.get("currency") || getDefaultCurrencyCode(),
        outletId: isSellIn ? null : (fd.get("outletId") || null),
        salesRepresentativeId: isSellIn ? null : (fd.get("salesRepresentativeId") || null),
        discount: Number(fd.get("discount") || 0),
        tax: Number(fd.get("tax") || 0),
        lines
      };
      try {
        await api(isEdit ? `/api/dms/orders/${encodeURIComponent(existing.id)}` : "/api/dms/orders", {
          method: isEdit ? "PUT" : "POST",
          headers: isEdit ? {} : { "Idempotency-Key": makeIdempotencyKey("ord") },
          body
        });
        closeModal(); toast("Đã lưu đơn hàng.", "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  }

  $("#btn-create-order")?.addEventListener("click", () => openOrderModal(null));
  region.addEventListener("click", async (ev) => {
    const step = ev.target.closest("[data-page-step]");
    if (step) { state.pageNumber = Math.max(1, state.pageNumber + Number(step.dataset.pageStep)); return load(); }
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = state.pageData.find((x) => String(x.id) === String(id));
    if (rowAction === "detail") {
      try {
        const ord = await api(`/api/dms/orders/${encodeURIComponent(id)}`);
        const linesHtml = (ord.lines || []).length
          ? `<div class="panel-header" style="margin:16px 0 8px"><h2>Chi tiết dòng hàng</h2></div>${ord.lines.map((l) => `<div class="detail-item" style="margin-bottom:6px"><strong>${escapeHtml(l.productName)} (${escapeHtml(l.productCode)})</strong><small>SL: ${l.quantity} × ${formatValue(l.unitPrice, "price", ord.currency)} = ${formatValue(l.lineTotal, "total", ord.currency)} ${l.isFreeGift ? "· Hàng KM" : ""}</small></div>`).join("")}`
          : "";
        return showRecordDetailsModal(ord, `Đơn hàng ${ord.orderNumber}`, "DmsOrder", linesHtml, ord.orderStatus === "Draft" ? { onEdit: () => openOrderModal(ord) } : null);
      } catch (e) { return toast(e.message, "error"); }
    }
    if (rowAction === "edit" && row) return openOrderModal(row);
    if (rowAction === "submit") {
      if (!confirm(t("Gửi duyệt đơn? Đơn sell-out sẽ giữ tồn khả dụng."))) return;
      try { await api(`/api/dms/orders/${encodeURIComponent(id)}/submit`, { method: "POST", body: {} }); toast("Đã gửi duyệt đơn.", "success"); load(); }
      catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "cancel") {
      if (!confirm(t("Hủy đơn này và giải phóng tồn giữ (nếu có)?"))) return;
      try { await api(`/api/dms/orders/${encodeURIComponent(id)}/cancel`, { method: "POST", body: {} }); toast("Đã hủy đơn.", "success"); load(); }
      catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "complete") {
      try { await api(`/api/dms/orders/${encodeURIComponent(id)}/complete`, { method: "POST", body: {} }); toast("Đã hoàn tất đơn hàng (Done).", "success"); load(); }
      catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "review") {
      showModal(`Duyệt / từ chối đơn ${row?.orderNumber || ""}`, "Nếu từ chối, toàn bộ tồn giữ sẽ được giải phóng và đơn quay về Draft.", `<form id="rev-form"><div class="form-grid">
        <label class="field full">Quyết định *<select name="decision" id="rev-dec" required><option value="Accepted">Accepted (Duyệt → Sale)</option><option value="Rejected">Rejected (Từ chối → Draft)</option></select></label>
        <label class="field full">Lý do từ chối (bắt buộc khi Rejected)<input name="rejectionReason" id="rev-reason"></label>
        <label class="field full">Ghi chú<textarea name="rejectionNote"></textarea></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Xác nhận</button></div></form>`);
      $("#rev-form").addEventListener("submit", async (ev2) => {
        ev2.preventDefault();
        const fd = new FormData(ev2.currentTarget);
        try {
          await api(`/api/dms/orders/${encodeURIComponent(id)}/review`, { method: "POST", body: { decision: fd.get("decision"), rejectionReason: fd.get("rejectionReason") || null, rejectionNote: fd.get("rejectionNote") || null } });
          closeModal(); toast("Đã xử lý duyệt đơn.", "success"); load();
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    }
    if (rowAction === "deliver" && row) {
      const ord = await api(`/api/dms/orders/${encodeURIComponent(id)}`);
      const whs = normalizeArray(await api(`/api/dms/warehouses?distributorId=${encodeURIComponent(ord.distributorId)}`).catch(() => []));
      showModal(`Giao hàng đơn ${ord.orderNumber}`, state.companySettings?.enableLotDateFefo ? "Công ty đang bật FEFO: tồn lot sẽ tự động trừ theo hạn sử dụng gần nhất." : "Hỗ trợ giao một phần hoặc toàn bộ nhiều đợt.", `<form id="dlv-form"><div class="form-grid">
        <label class="field full">Kho xuất *<select name="warehouseId" required>${selectOptionsHtml(whs, "", "Chọn kho NPP")}</select></label>
        <label class="field full">Ghi chú giao hàng<input name="note"></label>
      </div>
      <div style="margin:12px 0 6px;font-size:11px;font-weight:700">Số lượng giao đợt này</div>
      <div class="line-items-box">${(ord.lines || []).map((l) => `<div class="line-item-row"><span>${escapeHtml(l.productName)} (Đặt: ${l.quantity})</span><input type="number" class="dlv-qty" data-lid="${escapeHtml(l.id)}" step="any" min="0" max="${l.quantity}" value="${l.quantity}"><span></span></div>`).join("")}</div>
      <div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Xác nhận giao hàng</button></div></form>`, true);
      $("#dlv-form").addEventListener("submit", async (ev2) => {
        ev2.preventDefault();
        const fd = new FormData(ev2.currentTarget);
        const lines = $$("#dlv-form .dlv-qty").map((inp) => ({ orderLineId: inp.dataset.lid, deliveredQuantity: Number(inp.value || 0) })).filter((x) => x.deliveredQuantity > 0);
        try {
          await api(`/api/dms/orders/${encodeURIComponent(id)}/deliveries`, { method: "POST", body: { warehouseId: fd.get("warehouseId"), note: fd.get("note") || null, lines } });
          closeModal(); toast("Đã ghi nhận giao hàng.", "success"); load();
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    }
  });
  await load();
}

// 3. PROMOTIONS (GT ONLY)
async function renderPromotions(content) {
  setBreadcrumbs("Khuyến mãi (CTKM)");
  content.innerHTML = `${pageHeading("Chương trình khuyến mãi (CTKM — kênh GT)", "Quản lý CTKM GT, kiểm tra tồn quà tặng theo NPP, đăng ký suất và chatter kiểm toán.", `<button class="button button-primary" id="btn-create-promo" type="button">＋ Tạo CTKM</button>`)}<div id="promo-region">${loadingPanel()}</div>`;
  const region = $("#promo-region");

  async function load() {
    try {
      const rows = normalizeArray(await api("/api/dms/promotions"));
      state.pageData = rows;
      const draw = () => renderDataTable(region, {
        rows: state.pageData, search: state.search,
        onSearch: (v, cb) => { state.search = v; draw(); cb(); },
        columns: [["code", "Mã CTKM"], ["name", "Tên CTKM"], ["promotionType", "Loại"], ["startDate", "Từ ngày"], ["endDate", "Đến ngày"], ["currency", "Tiền tệ"], ["rewardValue", "Giá trị thưởng", (r) => r.promotionType === "DiscountPercent" ? `${r.rewardValue}%` : escapeHtml(formatValue(r.rewardValue, "rewardValue", r.currency))], ["maxRegistrationsPerOutlet", "Suất/outlet"], ["isActive", "Trạng thái"]],
        actions: [{ id: "detail", label: "Chi tiết" }, { id: "audit", label: "Chatter" }, { id: "register", label: "Đăng ký outlet" }, { id: "edit", label: "Sửa" }, { id: "delete", label: "Xóa", danger: true }]
      });
      draw();
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }

  async function openPromoForm(row = null) {
    const isEdit = Boolean(row);
    const prods = normalizeArray(await api("/api/dms/products").catch(() => []));
    const today = formatDateInput(new Date());
    showModal(isEdit ? "Cập nhật CTKM" : "Tạo CTKM", "Mọi thay đổi cấu hình được ghi log tại chatter kiểm toán.", `<form id="promo-form"><div class="form-grid">
      <label class="field">Mã CTKM *<input name="code" value="${escapeHtml(row?.code || "")}" ${isEdit ? "readonly" : "required"}></label>
      <label class="field">Tên CTKM *<input name="name" value="${escapeHtml(row?.name || "")}" required></label>
      <label class="field">Loại thưởng<select name="promotionType"><option value="DiscountPercent" ${row?.promotionType === "DiscountPercent" ? "selected" : ""}>DiscountPercent (%)</option><option value="DiscountAmount" ${row?.promotionType === "DiscountAmount" ? "selected" : ""}>DiscountAmount (Tiền)</option><option value="FreeGift" ${row?.promotionType === "FreeGift" ? "selected" : ""}>FreeGift (Tặng SP)</option><option value="Posm" ${row?.promotionType === "Posm" ? "selected" : ""}>Posm</option></select></label>
      <label class="field">Tiền tệ *<select name="currency" required>${currencyOptionsHtml(row?.currency || "")}</select></label>
      <label class="field">Giá trị thưởng<input name="rewardValue" type="number" step="any" min="0" value="${escapeHtml(row?.rewardValue ?? 0)}"></label>
      <label class="field">Từ ngày *<input name="startDate" type="date" value="${escapeHtml((row?.startDate || today).slice(0, 10))}" required></label>
      <label class="field">Đến ngày *<input name="endDate" type="date" value="${escapeHtml((row?.endDate || today).slice(0, 10))}" required></label>
      <label class="field">Đơn tối thiểu<input name="minOrderAmount" type="number" step="any" min="0" value="${escapeHtml(row?.minOrderAmount ?? 0)}"></label>
      <label class="field">Số suất tối đa / outlet<input name="maxRegistrationsPerOutlet" type="number" min="1" value="${escapeHtml(row?.maxRegistrationsPerOutlet ?? 1)}"></label>
      <label class="field">Sản phẩm tặng (nếu FreeGift)<select name="freeProductId">${selectOptionsHtml(prods, row?.freeProductId, "Không chọn", "id", (p) => `${p.name} (${p.sku})`)}</select></label>
      <label class="field">Số lượng tặng<input name="freeQuantity" type="number" step="any" min="0" value="${escapeHtml(row?.freeQuantity ?? "")}"></label>
      <div class="field full"><div class="switch-grid">
        <label class="switch-card"><input type="checkbox" name="isBackgroundDefault" ${row?.isBackgroundDefault ? "checked" : ""}><div><strong>CTKM nền mặc định</strong></div></label>
        <label class="switch-card"><input type="checkbox" name="allowStacking" ${row?.allowStacking ? "checked" : ""}><div><strong>Cho phép áp dụng đồng thời</strong></div></label>
        <label class="switch-card"><input type="checkbox" name="isActive" ${row?.isActive !== false ? "checked" : ""}><div><strong>Đang kích hoạt</strong></div></label>
      </div></div>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`, true);
    $("#promo-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = ev.currentTarget;
      const body = {
        code: row?.code || f.code.value, name: f.name.value, promotionType: f.promotionType.value,
        currency: f.currency.value || getDefaultCurrencyCode(),
        rewardValue: Number(f.rewardValue.value || 0), startDate: f.startDate.value, endDate: f.endDate.value,
        minOrderAmount: Number(f.minOrderAmount.value || 0), maxRegistrationsPerOutlet: Number(f.maxRegistrationsPerOutlet.value || 1),
        freeProductId: f.freeProductId.value || null, freeQuantity: f.freeQuantity.value ? Number(f.freeQuantity.value) : null,
        isBackgroundDefault: f.isBackgroundDefault.checked, allowStacking: f.allowStacking.checked,
        isActive: f.isActive.checked, conditionJson: row?.conditionJson || "{}"
      };
      try {
        await api(isEdit ? `/api/dms/promotions/${encodeURIComponent(row.id)}` : "/api/dms/promotions", { method: isEdit ? "PUT" : "POST", body });
        closeModal(); toast("Đã lưu CTKM.", "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  }

  $("#btn-create-promo").addEventListener("click", () => openPromoForm());
  region.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-row-action]");
    if (!btn) return;
    const { rowAction, id } = btn.dataset;
    const row = state.pageData.find((x) => String(x.id) === String(id));
    if (rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết CTKM", "PromotionProgram", "", { onEdit: () => openPromoForm(row) });
    if (rowAction === "edit" && row) return openPromoForm(row);
    if (rowAction === "delete") {
      if (!confirm(t("Xóa CTKM này?"))) return;
      try { await api(`/api/dms/promotions/${encodeURIComponent(id)}`, { method: "DELETE" }); toast("Đã xóa CTKM.", "success"); load(); } catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "audit") {
      try {
        const logs = normalizeArray(await api(`/api/dms/promotions/${encodeURIComponent(id)}/audit`));
        showModal(`Chatter thay đổi CTKM: ${row?.name || ""}`, "Lịch sử chỉnh sửa từng trường.", logs.length
          ? logs.map((l) => `<div class="detail-item" style="margin-bottom:8px"><strong>${escapeHtml(l.fieldName)} · ${escapeHtml(l.actor)}</strong><small>${escapeHtml(formatValue(l.changedAt, "changedAt"))}</small><div style="font-size:11px;margin-top:4px">${escapeHtml(l.oldValue || "—")} → <strong>${escapeHtml(l.newValue || "—")}</strong></div></div>`).join("")
          : `<div class="empty-state">Chưa có thay đổi nào được ghi nhận.</div>`);
      } catch (e) { toast(e.message, "error"); }
    }
    if (rowAction === "register") {
      const outlets = normalizeArray(await api("/api/dms/outlets?channel=GT&page=1&pageSize=200").catch(() => []));
      showModal(`Đăng ký suất CTKM: ${row?.name || ""}`, `Tối đa ${row?.maxRegistrationsPerOutlet || 1} suất/outlet.`, `<form id="regp-form"><div class="form-grid">
        <label class="field full">Điểm bán GT *<select name="outletId" required>${selectOptionsHtml(outlets, "", "Chọn điểm bán GT")}</select></label>
        <label class="field full">Số suất đăng ký *<input name="slots" type="number" min="1" value="1" required></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Đăng ký</button></div></form>`);
      $("#regp-form").addEventListener("submit", async (ev2) => {
        ev2.preventDefault();
        const fd = new FormData(ev2.currentTarget);
        try {
          await api(`/api/dms/promotions/${encodeURIComponent(id)}/register`, { method: "POST", body: { outletId: fd.get("outletId"), slots: Number(fd.get("slots")) } });
          closeModal(); toast("Đã đăng ký suất CTKM.", "success");
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    }
  });
  await load();
}

// 4. INVENTORY, RECEIPTS, WAREHOUSES, OPTIONAL LOT/DATE & MIN/MAX
async function renderInventoryWorkspace(content) {
  setBreadcrumbs("Kho & tồn kho");
  if (!["stock", "receipts", "warehouses", "lots", "minmax"].includes(state.tab)) state.tab = "stock";
  const tabs = [
    { label: "Tồn kho NPP", value: "stock" },
    { label: "Phiếu nhập sell-in", value: "receipts" },
    { label: "Kho & loại kho", value: "warehouses" },
    { label: "Lot/date & FEFO", value: "lots" },
    { label: "Min/max & cảnh báo", value: "minmax" }
  ];
  const dists = normalizeArray(await api("/api/dms/distributors").catch(() => []));
  if (!state.selectedDistributorId && dists.length) state.selectedDistributorId = dists[0].id;

  const topAction = state.tab === "receipts"
    ? `<button class="button button-primary" id="btn-inv-create-rec" type="button">＋ Tạo phiếu nhập</button>`
    : state.tab === "warehouses"
      ? `<button class="button" id="btn-inv-create-wht" type="button">＋ Loại kho</button><button class="button button-primary" id="btn-inv-create-wh" type="button">＋ Tạo kho NPP</button>`
      : state.tab === "lots" && state.companySettings?.enableLotDateFefo
        ? `<button class="button button-primary" id="btn-inv-declare-lot" type="button">＋ Khai báo lot/date</button>`
        : state.tab === "minmax" && state.companySettings?.enableMinMaxStockAlert
          ? `<button class="button button-primary" id="btn-inv-create-rule" type="button">＋ Thêm ngưỡng min/max</button>` : "";

  content.innerHTML = `${pageHeading("Quản lý kho, nhập kho & module nâng cao", "Theo dõi tồn thực tế/giữ/khả dụng, nhập kho sell-in, lot/date FEFO và cảnh báo min/max.", topAction)}${renderTabs(tabs, state.tab)}<div id="inv-region">${loadingPanel()}</div>`;
  const region = $("#inv-region");

  if (state.tab === "stock") {
    if (!state.selectedDistributorId) {
      region.innerHTML = `<div class="panel"><div class="empty-state">Chưa có NPP để xem tồn kho.</div></div>`;
      return;
    }
    const rows = normalizeArray(await api(`/api/dms/inventory?distributorId=${encodeURIComponent(state.selectedDistributorId)}`));
    state.pageData = rows;
    renderDataTable(region, {
      rows, search: state.search,
      onSearch: (v, cb) => { state.search = v; renderInventoryWorkspace(content); cb(); },
      toolbarHtml: `<select id="inv-dist" class="filter-control">${selectOptionsHtml(dists, state.selectedDistributorId, null)}</select>`,
      columns: [["warehouseName", "Kho"], ["sku", "SKU"], ["name", "Sản phẩm"], ["unit", "ĐVT"], ["onHandQuantity", "Tồn thực tế"], ["reservedQuantity", "Đang giữ"], ["availableQuantity", "Khả dụng"], ["stockedAt", "Cập nhật"]],
      actions: [{ id: "adjust", label: "Điều chỉnh kiểm kê" }]
    });
    $("#inv-dist")?.addEventListener("change", (e) => { state.selectedDistributorId = e.target.value; renderInventoryWorkspace(content); });
    region.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-row-action='adjust']");
      if (!btn) return;
      const tr = btn.closest("tr");
      const row = state.pageData[[...tr.parentElement.children].indexOf(tr)];
      if (!row) return;
      showModal(`Điều chỉnh tồn: ${row.name}`, `Kho: ${row.warehouseName} · Đang giữ: ${row.reservedQuantity}`, `<form id="adj-form"><div class="form-grid">
        <label class="field full">Số lượng thực tế mới (>= ${row.reservedQuantity}) *<input name="onHandQuantity" type="number" step="any" min="${row.reservedQuantity}" value="${row.onHandQuantity}" required></label>
        <label class="field full">Lý do kiểm kê *<textarea name="adjustmentNote" required placeholder="Nhập lý do điều chỉnh"></textarea></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Cập nhật tồn</button></div></form>`);
      $("#adj-form").addEventListener("submit", async (ev2) => {
        ev2.preventDefault();
        const fd = new FormData(ev2.currentTarget);
        try {
          await api("/api/dms/inventory", { method: "PUT", body: { warehouseId: row.warehouseId, productId: row.productId, onHandQuantity: Number(fd.get("onHandQuantity")), adjustmentNote: fd.get("adjustmentNote") } });
          closeModal(); toast("Đã điều chỉnh tồn kho.", "success"); renderInventoryWorkspace(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
  } else if (state.tab === "receipts") {
    const rows = normalizeArray(await api("/api/dms/inventory/receipts"));
    state.pageData = rows;
    renderDataTable(region, {
      rows, search: state.search,
      onSearch: (v, cb) => { state.search = v; renderInventoryWorkspace(content); cb(); },
      columns: [["source", "Nguồn"], ["sourceReference", "Mã tham chiếu"], ["status", "Trạng thái"], ["createdAt", "Ngày tạo"], ["postedAt", "Ngày ghi tăng"]],
      actions: (r) => [{ id: "detail", label: "Chi tiết" }, ...(r.status === "Draft" ? [{ id: "post", label: "Ghi tăng tồn" }] : [])]
    });
    $("#btn-inv-create-rec")?.addEventListener("click", async () => {
      const prods = normalizeArray(await api("/api/dms/products").catch(() => []));
      const firstDist = dists[0]?.id || "";
      const whs = firstDist ? normalizeArray(await api(`/api/dms/warehouses?distributorId=${encodeURIComponent(firstDist)}`).catch(() => [])) : [];
      showModal("Tạo phiếu nhập kho sell-in", "Trạng thái Draft chưa cộng tồn cho tới khi bấm Ghi tăng tồn.", `<form id="rec-form"><div class="form-grid">
        <label class="field">NPP *<select name="distributorId" id="rf-dist" required>${selectOptionsHtml(dists, firstDist, "Chọn NPP")}</select></label>
        <label class="field">Kho nhập *<select name="warehouseId" id="rf-wh" required>${selectOptionsHtml(whs, "", "Chọn kho")}</select></label>
        <label class="field">Nguồn *<select name="source"><option value="Manual">Manual</option><option value="Api">Api</option></select></label>
        <label class="field">Mã tham chiếu (bắt buộc nếu Api)<input name="sourceReference"></label>
      </div>
      <div style="margin:12px 0 6px;display:flex;justify-content:space-between;align-items:center"><strong style="font-size:11px">Dòng sản phẩm nhập</strong><button type="button" class="button button-small" id="btn-add-rline">＋ Thêm dòng</button></div>
      <div id="rec-lines" class="line-items-box"></div>
      <div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu phiếu</button></div></form>`, true);
      const box = $("#rec-lines");
      const addLine = () => {
        const d = document.createElement("div");
        d.className = "line-item-row cols-4";
        d.innerHTML = `<select class="rl-prod" required>${selectOptionsHtml(prods, "", "Chọn sản phẩm", "id", (p) => `${p.name} (${p.sku})`)}</select>
          <input class="rl-lot" placeholder="Số Lot (tùy chọn)">
          <input class="rl-exp" type="date" title="Hạn sử dụng">
          <input class="rl-qty" type="number" step="any" min="0.01" value="1" required>
          <button type="button" class="button button-small button-danger rl-del">×</button>`;
        d.querySelector(".rl-del").addEventListener("click", () => { if (box.children.length > 1) d.remove(); });
        box.appendChild(d);
      };
      addLine();
      $("#btn-add-rline").addEventListener("click", addLine);
      $("#rf-dist").addEventListener("change", async (e) => {
        const list = normalizeArray(await api(`/api/dms/warehouses?distributorId=${encodeURIComponent(e.target.value)}`).catch(() => []));
        $("#rf-wh").innerHTML = selectOptionsHtml(list, "", "Chọn kho");
      });
      $("#rec-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        const lines = [...box.children].map((r) => ({
          productId: r.querySelector(".rl-prod").value,
          quantity: Number(r.querySelector(".rl-qty").value),
          lotNumber: r.querySelector(".rl-lot").value.trim() || null,
          expirationDate: r.querySelector(".rl-exp").value || null
        }));
        try {
          await api("/api/dms/inventory/receipts", { method: "POST", body: { distributorId: fd.get("distributorId"), warehouseId: fd.get("warehouseId"), source: fd.get("source"), sourceReference: fd.get("sourceReference") || null, lines } });
          closeModal(); toast("Đã tạo phiếu nhập.", "success"); renderInventoryWorkspace(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
    region.addEventListener("click", async (ev) => {
      const btn = ev.target.closest("[data-row-action]");
      if (!btn) return;
      const row = state.pageData.find((x) => String(x.id) === String(btn.dataset.id));
      if (btn.dataset.rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết phiếu nhập kho", "StockReceipt");
      if (btn.dataset.rowAction === "post") {
        if (!confirm(t("Ghi nhận phiếu nhập này vào tồn kho?"))) return;
        try { await api(`/api/dms/inventory/receipts/${encodeURIComponent(btn.dataset.id)}/post`, { method: "POST", body: {} }); toast("Đã ghi tăng tồn kho.", "success"); renderInventoryWorkspace(content); }
        catch (e) { toast(e.message, "error"); }
      }
    });
  } else if (state.tab === "warehouses") {
    const [whs, types] = await Promise.all([
      state.selectedDistributorId ? api(`/api/dms/warehouses?distributorId=${encodeURIComponent(state.selectedDistributorId)}`).catch(() => []) : Promise.resolve([]),
      api("/api/dms/warehouse-types").catch(() => [])
    ]);
    state.pageData = normalizeArray(whs);
    renderDataTable(region, {
      rows: state.pageData,
      toolbarHtml: `<select id="wh-dist" class="filter-control">${selectOptionsHtml(dists, state.selectedDistributorId, null)}</select><span class="cell-secondary">Loại kho hiện có: ${normalizeArray(types).map((t) => `${escapeHtml(t.name)} (${escapeHtml(t.code)})`).join(", ") || "Chưa có"}</span>`,
      columns: [["code", "Mã kho"], ["name", "Tên kho"], ["isDefault", "Kho mặc định"], ["allocationPriority", "Độ ưu tiên"], ["warehouseTypes", "Loại kho", (r) => (r.warehouseTypes || []).map((t) => escapeHtml(t.name)).join(", ") || "—"]]
    });
    $("#wh-dist")?.addEventListener("change", (e) => { state.selectedDistributorId = e.target.value; renderInventoryWorkspace(content); });
    $("#btn-inv-create-wht")?.addEventListener("click", () => {
      showModal("Thêm loại kho", "", `<form id="wht-form"><div class="form-grid"><label class="field">Mã loại *<input name="code" required></label><label class="field">Tên loại kho *<input name="name" required></label></div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`);
      $("#wht-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        try { await api("/api/dms/warehouse-types", { method: "POST", body: Object.fromEntries(new FormData(ev.currentTarget)) }); closeModal(); toast("Đã tạo loại kho.", "success"); renderInventoryWorkspace(content); }
        catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
    $("#btn-inv-create-wh")?.addEventListener("click", () => {
      showModal("Tạo kho NPP", "", `<form id="wh-form"><div class="form-grid">
        <label class="field">NPP *<select name="distributorId" required>${selectOptionsHtml(dists, state.selectedDistributorId, "Chọn NPP")}</select></label>
        <label class="field">Mã kho *<input name="code" required></label>
        <label class="field">Tên kho *<input name="name" required></label>
        <label class="field">Độ ưu tiên xuất<input name="allocationPriority" type="number" value="1"></label>
        <label class="field full"><input type="checkbox" name="isDefault" style="width:auto;min-height:auto"> Đặt làm kho mặc định</label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`);
      $("#wh-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const f = ev.currentTarget;
        try {
          await api("/api/dms/warehouses", { method: "POST", body: { distributorId: f.distributorId.value, code: f.code.value, name: f.name.value, isDefault: f.isDefault.checked, allocationPriority: Number(f.allocationPriority.value || 1), warehouseTypeIds: [] } });
          closeModal(); toast("Đã tạo kho.", "success"); renderInventoryWorkspace(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
  } else if (state.tab === "lots") {
    if (!state.companySettings?.enableLotDateFefo) {
      region.innerHTML = `<div class="panel"><div class="empty-state"><strong>Module Lot/Date &amp; FEFO đang tắt</strong>Vào mục <b>Quản trị → Cấu hình công ty</b> và bật <code>EnableLotDateFefo</code> để sử dụng.</div></div>`;
      return;
    }
    const whs = state.selectedDistributorId ? normalizeArray(await api(`/api/dms/warehouses?distributorId=${encodeURIComponent(state.selectedDistributorId)}`).catch(() => [])) : [];
    if (!state.selectedWarehouseId && whs.length) state.selectedWarehouseId = whs[0].id;
    const rows = state.selectedWarehouseId ? normalizeArray(await api(`/api/dms/inventory/lots?warehouseId=${encodeURIComponent(state.selectedWarehouseId)}`).catch(() => [])) : [];
    renderDataTable(region, {
      rows,
      toolbarHtml: `<select id="lot-dist" class="filter-control">${selectOptionsHtml(dists, state.selectedDistributorId, null)}</select><select id="lot-wh" class="filter-control">${selectOptionsHtml(whs, state.selectedWarehouseId, "Chọn kho")}</select>`,
      columns: [["sku", "SKU"], ["name", "Sản phẩm"], ["lotNumber", "Số lot"], ["productionDate", "NSX"], ["expirationDate", "HSD"], ["onHandQuantity", "Tồn lot"], ["remainingPercent", "% còn lại"], ["alertColor", "Cảnh báo"]]
    });
    $("#lot-dist")?.addEventListener("change", (e) => { state.selectedDistributorId = e.target.value; state.selectedWarehouseId = ""; renderInventoryWorkspace(content); });
    $("#lot-wh")?.addEventListener("change", (e) => { state.selectedWarehouseId = e.target.value; renderInventoryWorkspace(content); });
    $("#btn-inv-declare-lot")?.addEventListener("click", async () => {
      const prods = normalizeArray(await api("/api/dms/products").catch(() => []));
      showModal("Khai báo / phân bổ lot & HSD", "Tổng số lượng các lot phải <= tồn hiện có của kho.", `<form id="lot-form"><div class="form-grid">
        <label class="field">Kho *<select name="warehouseId" required>${selectOptionsHtml(whs, state.selectedWarehouseId, "Chọn kho")}</select></label>
        <label class="field">Sản phẩm *<select name="productId" required>${selectOptionsHtml(prods, "", "Chọn SP", "id", (p) => `${p.name} (${p.sku})`)}</select></label>
        <label class="field">Số lot *<input name="lotNumber" required></label>
        <label class="field">Số lượng *<input name="quantity" type="number" step="any" min="0.01" required></label>
        <label class="field">Ngày sản xuất<input name="productionDate" type="date"></label>
        <label class="field">Hạn sử dụng *<input name="expirationDate" type="date" required></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu lot</button></div></form>`);
      $("#lot-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        try {
          await api("/api/dms/inventory/lots", { method: "PUT", body: { warehouseId: fd.get("warehouseId"), productId: fd.get("productId"), lines: [{ lotNumber: fd.get("lotNumber"), productionDate: fd.get("productionDate") || null, expirationDate: fd.get("expirationDate"), quantity: Number(fd.get("quantity")) }] } });
          closeModal(); toast("Đã khai báo Lot.", "success"); renderInventoryWorkspace(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
  } else if (state.tab === "minmax") {
    if (!state.companySettings?.enableMinMaxStockAlert) {
      region.innerHTML = `<div class="panel"><div class="empty-state"><strong>Module cảnh báo Min/Max Stock đang tắt</strong>Vào mục <b>Quản trị → Cấu hình công ty</b> và bật <code>EnableMinMaxStockAlert</code> để sử dụng.</div></div>`;
      return;
    }
    const [rules, alerts] = await Promise.all([
      api("/api/dms/inventory/min-max-rules").catch(() => []),
      api("/api/dms/inventory/alerts").catch(() => ({ overMaxAlerts: [], missingRuleAlerts: [] }))
    ]);
    region.innerHTML = `<div class="stats-grid" style="grid-template-columns:repeat(2,minmax(0,1fr));margin-bottom:16px">
      <article class="stat-card"><div class="stat-top"><span>Vượt ngưỡng max × 1.5</span></div><div class="stat-number">${(alerts.overMaxAlerts || []).length}</div></article>
      <article class="stat-card"><div class="stat-top"><span>SKU có tồn chưa cài min stock</span></div><div class="stat-number">${(alerts.missingRuleAlerts || []).length}</div></article>
    </div><div id="mm-table"></div>`;
    renderDataTable($("#mm-table"), {
      rows: normalizeArray(rules),
      columns: [["criterionType", "Tiêu chí"], ["minValue", "Min"], ["maxValue", "Max"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"], ["isActive", "Trạng thái"]]
    });
    $("#btn-inv-create-rule")?.addEventListener("click", async () => {
      const prods = normalizeArray(await api("/api/dms/products").catch(() => []));
      const today = formatDateInput(new Date());
      showModal("Thêm ngưỡng min/max stock", "", `<form id="mm-form"><div class="form-grid">
        <label class="field">NPP (để trống = tất cả)<select name="distributorId">${selectOptionsHtml(dists, "", "Tất cả NPP")}</select></label>
        <label class="field">Sản phẩm (để trống = tất cả)<select name="productId">${selectOptionsHtml(prods, "", "Tất cả SKU", "id", (p) => `${p.name} (${p.sku})`)}</select></label>
        <label class="field">Tiêu chí<select name="criterionType"><option value="Quantity">Quantity (Số lượng)</option><option value="SkuAmount">SkuAmount (Tiền SKU)</option><option value="WarehouseValue">WarehouseValue (Tổng kho)</option></select></label>
        <label class="field">Từ ngày<input name="effectiveFrom" type="date" value="${today}" required></label>
        <label class="field">Min *<input name="minValue" type="number" step="any" min="0" value="10" required></label>
        <label class="field">Max *<input name="maxValue" type="number" step="any" min="0" value="100" required></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu ngưỡng</button></div></form>`);
      $("#mm-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        try {
          await api("/api/dms/inventory/min-max-rules", { method: "POST", body: { distributorId: fd.get("distributorId") || null, productId: fd.get("productId") || null, criterionType: fd.get("criterionType"), minValue: Number(fd.get("minValue")), maxValue: Number(fd.get("maxValue")), effectiveFrom: fd.get("effectiveFrom"), isActive: true } });
          closeModal(); toast("Đã lưu ngưỡng Min/Max.", "success"); renderInventoryWorkspace(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
  }
}

// 5. VISITS & MCP
async function renderVisitsWorkspace(content) {
  setBreadcrumbs("Viếng thăm & MCP");
  if (!["plans", "planned", "actual"].includes(state.tab)) state.tab = "plans";
  const tabs = [
    { label: "Kế hoạch MCP", value: "plans" },
    { label: "Lịch dự kiến (91 ngày)", value: "planned" },
    { label: "Lượt viếng thăm GPS", value: "actual" }
  ];
  const btn = state.tab === "plans"
    ? `<button class="button button-primary" id="btn-create-mcp" type="button">＋ Tạo kế hoạch MCP</button>`
    : state.tab === "actual"
      ? `<button class="button button-primary" id="btn-checkin" type="button">＋ Check-in điểm bán</button>` : "";
  content.innerHTML = `${pageHeading("Kế hoạch MCP & viếng thăm thị trường (GT & MT)", "Quản lý MCP, sinh lịch dự kiến và check-in/out GPS (khóa tạo đơn với kênh MT).", btn)}${renderTabs(tabs, state.tab)}<div id="visit-region">${loadingPanel()}</div>`;
  const region = $("#visit-region");

  if (state.tab === "plans") {
    const rows = normalizeArray(await api("/api/dms/visit-plans").catch(() => []));
    state.pageData = rows;
    renderDataTable(region, {
      rows, search: state.search,
      onSearch: (v, cb) => { state.search = v; renderVisitsWorkspace(content); cb(); },
      columns: [["frequencyType", "Chu kỳ"], ["visitsPerPeriod", "Số lượt"], ["preferredDays", "Ngày ưu tiên"], ["effectiveFrom", "Từ ngày"], ["effectiveTo", "Đến ngày"], ["isActive", "Trạng thái"]],
      actions: [{ id: "detail", label: "Chi tiết" }, { id: "deactivate", label: "Ngừng kế hoạch", danger: true }]
    });
    $("#btn-create-mcp")?.addEventListener("click", async () => {
      const [outlets, emps, routes] = await Promise.all([
        api("/api/dms/outlets?page=1&pageSize=200").catch(() => []),
        api("/api/dms/employees").catch(() => []),
        api("/api/dms/routes").catch(() => [])
      ]);
      const today = formatDateInput(new Date());
      showModal("Tạo kế hoạch MCP", "Weekly/Biweekly: thứ 0..6 (0=CN); Monthly: ngày 1..28.", `<form id="mcp-form"><div class="form-grid">
        <label class="field">Điểm bán *<select name="outletId" required>${selectOptionsHtml(normalizeArray(outlets), "", "Chọn điểm bán", "id", (o) => `${o.name} (${o.channel})`)}</select></label>
        <label class="field">Nhân sự *<select name="employeeId" required>${selectOptionsHtml(normalizeArray(emps), "", "Chọn nhân sự", "id", (e) => `${e.fullName} (${e.businessChannel || ""})`)}</select></label>
        <label class="field">Tuyến (Route)<select name="routeId">${selectOptionsHtml(normalizeArray(routes), "", "Theo Outlet")}</select></label>
        <label class="field">Chu kỳ *<select name="frequencyType" id="mcp-freq"><option value="Weekly">Weekly</option><option value="Biweekly">Biweekly</option><option value="Monthly">Monthly</option></select></label>
        <label class="field">Số lượt / chu kỳ *<input name="visitsPerPeriod" type="number" min="1" value="1" required></label>
        <label class="field full">Ngày ưu tiên *<select name="preferredDays" id="mcp-days" multiple style="min-height:92px"></select><span class="field-hint">Giữ Ctrl để chọn nhiều ngày.</span></label>
        <label class="field">Từ ngày *<input name="effectiveFrom" type="date" value="${today}" required></label>
        <label class="field">Đến ngày<input name="effectiveTo" type="date"></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu MCP</button></div></form>`);
      const syncMcpDays = () => {
        const freq = $("#mcp-freq").value;
        const daySel = $("#mcp-days");
        if (freq === "Monthly") {
          daySel.innerHTML = Array.from({ length: 28 }, (_, i) => i + 1)
            .map((d) => `<option value="${d}" ${d === 1 ? "selected" : ""}>${escapeHtml(t(`Ngày ${d}`))}</option>`).join("");
        } else {
          const weekdays = [
            [1, "Thứ 2"], [2, "Thứ 3"], [3, "Thứ 4"], [4, "Thứ 5"], [5, "Thứ 6"], [6, "Thứ 7"], [0, "Chủ nhật"]
          ];
          daySel.innerHTML = weekdays.map(([val, lbl]) => `<option value="${val}" ${val === 1 ? "selected" : ""}>${escapeHtml(t(lbl))}</option>`).join("");
        }
      };
      $("#mcp-freq").addEventListener("change", syncMcpDays);
      syncMcpDays();
      $("#mcp-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        const preferredDays = [...$("#mcp-days").selectedOptions].map((o) => Number(o.value)).filter(Number.isFinite);
        try {
          await api("/api/dms/visit-plans", { method: "POST", body: { outletId: fd.get("outletId"), employeeId: fd.get("employeeId"), routeId: fd.get("routeId") || null, frequencyType: fd.get("frequencyType"), visitsPerPeriod: Number(fd.get("visitsPerPeriod")), preferredDays, effectiveFrom: fd.get("effectiveFrom"), effectiveTo: fd.get("effectiveTo") || null } });
          closeModal(); toast("Đã tạo kế hoạch MCP.", "success"); renderVisitsWorkspace(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });
    region.addEventListener("click", async (ev) => {
      const btnEl = ev.target.closest("[data-row-action]");
      if (!btnEl) return;
      const row = state.pageData.find((x) => String(x.id) === String(btnEl.dataset.id));
      if (btnEl.dataset.rowAction === "detail" && row) return showRecordDetailsModal(row, "Chi tiết kế hoạch MCP", "OutletVisitPlan");
      if (btnEl.dataset.rowAction === "deactivate") {
        if (!confirm(t("Ngừng kế hoạch viếng thăm này?"))) return;
        try { await api(`/api/dms/visit-plans/${encodeURIComponent(btnEl.dataset.id)}/deactivate`, { method: "POST", body: {} }); toast("Đã ngừng kế hoạch.", "success"); renderVisitsWorkspace(content); }
        catch (e) { toast(e.message, "error"); }
      }
    });
  } else if (state.tab === "planned") {
    const from = state.filters?.from || formatDateInput(new Date());
    const to = state.filters?.to || formatDateInput(new Date(Date.now() + 6 * 86400000));
    const res = await api(`/api/dms/visits/planned?${new URLSearchParams({ from, to })}`).catch(() => ({ plannedVisits: [] }));
    const rows = normalizeArray(res.plannedVisits || []);
    renderDataTable(region, {
      rows,
      toolbarHtml: `<label class="field">Từ<input id="vp-from" class="filter-control" type="date" value="${escapeHtml(from)}"></label><label class="field">Đến<input id="vp-to" class="filter-control" type="date" value="${escapeHtml(to)}"></label><button class="button button-small" id="btn-vp-load" type="button">Xem lịch</button>`,
      columns: [["plannedFor", "Ngày dự kiến"], ["employeeName", "Nhân sự"], ["outletName", "Điểm bán"], ["channel", "Kênh"], ["visitStatus", "Trạng thái"], ["isCompleted", "Hoàn tất"]]
    });
    $("#btn-vp-load")?.addEventListener("click", () => { state.filters = { from: $("#vp-from").value, to: $("#vp-to").value }; renderVisitsWorkspace(content); });
  } else {
    const rows = normalizeArray(await api("/api/dms/visits").catch(() => []));
    state.pageData = rows;
    renderDataTable(region, {
      rows, search: state.search,
      onSearch: (v, cb) => { state.search = v; renderVisitsWorkspace(content); cb(); },
      columns: [["channel", "Kênh"], ["status", "Trạng thái"], ["visitOutcomeType", "Kết quả"], ["checkInAt", "Check-in"], ["checkOutAt", "Check-out"], ["distanceMeters", "Sai số GPS (m)"], ["minTimeVisitMinutes", "Min time (phút)"]],
      actions: (r) => [{ id: "detail", label: "Chi tiết" }, ...(r.status === "InProgress" ? [{ id: "checkout", label: "Check-out" }] : [])]
    });

    $("#btn-checkin")?.addEventListener("click", async () => {
      const [outlets, emps] = await Promise.all([api("/api/dms/outlets?page=1&pageSize=200").catch(() => []), api("/api/dms/employees").catch(() => [])]);
      showModal("Check-in điểm bán GPS", `Bán kính cho phép: ${state.companySettings?.gpsRadiusMeters ?? 200}m · Min time visit: ${state.companySettings?.minTimeVisitMinutes ?? 0} phút.`, `<form id="ci-form"><div class="form-grid">
        <label class="field">Điểm bán *<select name="outletId" required>${selectOptionsHtml(normalizeArray(outlets), "", "Chọn điểm bán", "id", (o) => `${o.name} (${o.channel})`)}</select></label>
        <label class="field">Nhân sự<select name="employeeId">${selectOptionsHtml(normalizeArray(emps), state.user?.employeeId || "", "Mặc định bản thân", "id", (e) => e.fullName)}</select></label>
        <label class="field">Vĩ độ (latitude) *<input name="latitude" type="number" step="any" value="10.7769" required></label>
        <label class="field">Kinh độ (longitude) *<input name="longitude" type="number" step="any" value="106.7009" required></label>
        <label class="field full">Mục đích viếng thăm<select name="visitPurpose">${staticOptionsHtml(VISIT_PURPOSE_OPTIONS, "Viếng thăm định kỳ")}</select></label>
      </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Check-in</button></div></form>`);
      $("#ci-form").addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.currentTarget);
        try {
          await api("/api/dms/visits/check-in", { method: "POST", body: { outletId: fd.get("outletId"), employeeId: fd.get("employeeId") || null, latitude: Number(fd.get("latitude")), longitude: Number(fd.get("longitude")), visitPurpose: fd.get("visitPurpose") || null } });
          closeModal(); toast("Đã Check-in thành công.", "success"); renderVisitsWorkspace(content);
        } catch (e) { $("#modal-error").textContent = e.message; }
      });
    });

    region.addEventListener("click", async (ev) => {
      const btnEl = ev.target.closest("[data-row-action]");
      if (!btnEl) return;
      const row = state.pageData.find((x) => String(x.id) === String(btnEl.dataset.id));
      if (!row) return;
      if (btnEl.dataset.rowAction === "detail") return showRecordDetailsModal(row, "Chi tiết lượt viếng thăm", "FieldVisit");
      if (btnEl.dataset.rowAction === "checkout") {
        const isMt = row.channel === "MT";
        const orders = isMt ? [] : normalizeArray(await api("/api/dms/orders?orderType=SellOut&page=1&pageSize=100").catch(() => []));
        showModal("Check-out viếng thăm", isMt ? "Kênh MT: không liên kết đơn hàng sell-out." : `Thời gian tối thiểu cấu hình: ${row.minTimeVisitMinutes} phút.`, `<form id="co-form"><div class="form-grid">
          <label class="field">Vĩ độ *<input name="latitude" type="number" step="any" value="${row.checkInLatitude}" required></label>
          <label class="field">Kinh độ *<input name="longitude" type="number" step="any" value="${row.checkInLongitude}" required></label>
          ${!isMt ? `<label class="field full">Liên kết đơn sell-out (chỉ GT)<select name="dmsOrderId">${selectOptionsHtml(orders, "", "Không có đơn", "id", (o) => `${o.orderNumber} (${formatValue(o.total, "total", o.currency)})`)}</select></label>` : ""}
          <label class="field full">Kết quả / Ghi chú<textarea name="outcome" placeholder="Ghi nhận tình hình điểm bán, tồn kho, đối thủ..."></textarea></label>
        </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Check-out</button></div></form>`);
        $("#co-form").addEventListener("submit", async (ev2) => {
          ev2.preventDefault();
          const fd = new FormData(ev2.currentTarget);
          try {
            await api(`/api/dms/visits/${encodeURIComponent(row.id)}/check-out`, { method: "POST", body: { latitude: Number(fd.get("latitude")), longitude: Number(fd.get("longitude")), dmsOrderId: isMt ? null : (fd.get("dmsOrderId") || null), outcome: fd.get("outcome") || null } });
            closeModal(); toast("Đã Check-out thành công.", "success"); renderVisitsWorkspace(content);
          } catch (e) { $("#modal-error").textContent = e.message; }
        });
      }
    });
  }
}

// 6. POSM (Fixed MaterialType & Note field names)
async function renderPosmPage(content) {
  setBreadcrumbs("POSM");
  content.innerHTML = `${pageHeading("Phủ điểm bán / POSM", "Theo dõi lắp đặt POSM tại điểm bán GT & MT.", `<button class="button button-primary" id="btn-create-posm" type="button">＋ Thêm vị trí POSM</button>`)}<div id="posm-region">${loadingPanel()}</div>`;
  const region = $("#posm-region");

  async function load() {
    try {
      const qs = state.status ? `?status=${encodeURIComponent(state.status)}` : "";
      const rows = normalizeArray(await api(`/api/dms/posm${qs}`));
      state.pageData = rows;
      region.innerHTML = `<div class="table-panel" style="margin-bottom:14px"><div class="map-layout"><div class="map-placeholder"><div class="map-message">Vị trí hiển thị theo tọa độ Outlet từ API (${rows.length} điểm POSM).</div>${rows.slice(0, 20).map((r, i) => {
        const lat = Number(r.latitude); const lng = Number(r.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return "";
        const left = 10 + ((Math.abs(lng) * 13 + i * 19) % 80);
        const top = 10 + ((Math.abs(lat) * 17 + i * 23) % 75);
        return `<span class="map-marker" style="left:${left}%;top:${top}%" title="${escapeHtml(r.outletName)}"><span>•</span></span>`;
      }).join("")}</div><aside class="map-side"><h3>Điểm bán (${rows.length})</h3>${rows.slice(0, 8).map((r) => `<div class="map-list-item"><strong>${escapeHtml(r.outletName || "Điểm bán")} (${escapeHtml(r.channel || "")})</strong><small>${escapeHtml(r.materialType || "POSM")} · ${escapeHtml(r.status || "—")}</small></div>`).join("") || `<div class="empty-state">Chưa có POSM.</div>`}</aside></div></div><div id="posm-table"></div>`;
      renderDataTable($("#posm-table"), {
        rows, search: state.search,
        onSearch: (v, cb) => { state.search = v; load(); cb(); },
        toolbarHtml: `<select id="posm-st" class="filter-control"><option value="">Tất cả trạng thái</option>${["Planned", "Installed", "Removed"].map((s) => `<option ${state.status === s ? "selected" : ""}>${s}</option>`).join("")}</select>`,
        columns: [["outletName", "Điểm bán"], ["channel", "Kênh"], ["materialType", "Loại vật phẩm"], ["status", "Trạng thái"], ["installedAt", "Ngày lắp"], ["note", "Ghi chú"]]
      });
      $("#posm-st")?.addEventListener("change", (e) => { state.status = e.target.value; load(); });
    } catch (e) { region.innerHTML = `<div class="table-panel"><div class="error-state">${escapeHtml(e.message)}</div></div>`; }
  }

  $("#btn-create-posm").addEventListener("click", async () => {
    const outlets = normalizeArray(await api("/api/dms/outlets?page=1&pageSize=200").catch(() => []));
    showModal("Thêm vị trí POSM", "", `<form id="posm-form"><div class="form-grid">
      <label class="field full">Điểm bán *<select name="outletId" required>${selectOptionsHtml(outlets, "", "Chọn điểm bán", "id", (o) => `${o.name} (${o.channel})`)}</select></label>
      <label class="field">Loại vật phẩm (MaterialType) *<select name="materialType" required>${staticOptionsHtml(POSM_MATERIAL_OPTIONS, "Kệ trưng bày")}</select></label>
      <label class="field">Trạng thái<select name="status"><option value="Planned">Planned</option><option value="Installed">Installed</option><option value="Removed">Removed</option></select></label>
      <label class="field">Vĩ độ *<input name="latitude" type="number" step="any" value="10.7769" required></label>
      <label class="field">Kinh độ *<input name="longitude" type="number" step="any" value="106.7009" required></label>
      <label class="field">Ngày lắp đặt<input name="installedAt" type="datetime-local"></label>
      <label class="field">Link ảnh<input name="photoUrl"></label>
      <label class="field full">Ghi chú<textarea name="note"></textarea></label>
    </div><div class="form-error" id="modal-error"></div><div class="modal-actions"><button class="button" type="button" data-action="close-modal">Hủy</button><button class="button button-primary" type="submit">Lưu</button></div></form>`);
    $("#posm-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      try {
        await api("/api/dms/posm", { method: "POST", body: { outletId: fd.get("outletId"), materialType: fd.get("materialType"), status: fd.get("status"), latitude: Number(fd.get("latitude")), longitude: Number(fd.get("longitude")), installedAt: fd.get("installedAt") ? new Date(fd.get("installedAt")).toISOString() : null, photoUrl: fd.get("photoUrl") || null, note: fd.get("note") || null } });
        closeModal(); toast("Đã thêm vị trí POSM.", "success"); load();
      } catch (e) { $("#modal-error").textContent = e.message; }
    });
  });
  await load();
}
