import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { installBrowserShim } from "./helpers/dom-shim.js";

function createTrashTestHarness() {
  installBrowserShim();
  const elementsById = new Map();
  let lastInnerHtml = "";

  const makeEl = (tag = "div", attrs = {}) => {
    const handlers = new Map();
    const dataset = { ...attrs };
    const el = {
      id: attrs.id || "",
      tagName: tag.toUpperCase(),
      hidden: false,
      disabled: false,
      checked: false,
      value: attrs.value || "",
      textContent: attrs.textContent || "",
      dataset,
      style: {},
      _children: [],
      _html: "",
      classList: {
        _set: new Set(),
        add(c) { this._set.add(c); },
        remove(c) { this._set.delete(c); },
        toggle(c, force) {
          if (force === undefined) {
            if (this._set.has(c)) { this._set.delete(c); return false; }
            this._set.add(c);
            return true;
          }
          if (force) this._set.add(c); else this._set.delete(c);
          return Boolean(force);
        },
        contains(c) { return this._set.has(c); }
      },
      append(node) { this._children.push(node); },
      appendChild(node) { this._children.push(node); },
      remove() {},
      contains() { return false; },
      setAttribute(k, v) { this[k] = v; },
      getAttribute(k) { return this[k] ?? null; },
      addEventListener(type, fn) {
        if (!handlers.has(type)) handlers.set(type, []);
        handlers.get(type).push(fn);
      },
      async trigger(type, event = {}) {
        for (const fn of handlers.get(type) || []) {
          await fn({ target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...event });
        }
      },
      get innerHTML() { return this._html; },
      set innerHTML(val) {
        this._html = String(val ?? "");
        lastInnerHtml = this._html;
        this._bySelector = new Map();

        if (/data-trash-filter/.test(this._html)) {
          const trashSel = makeEl("select", { trashFilter: "true" });
          const selectedOpt = this._html.match(/data-trash-filter[^>]*>[\s\S]*?<option\b[^>]*value="([^"]*)"[^>]*\bselected\b/i);
          trashSel.value = selectedOpt ? selectedOpt[1] : "active";
          this._bySelector.set("[data-trash-filter]", [trashSel]);
        }
        if (/data-action-bar/.test(this._html)) {
          const bar = makeEl("div", { actionBar: "true" });
          this._bySelector.set("[data-action-bar]", [bar]);
        }
        if (/data-bulk-restore/.test(this._html)) {
          const restoreBtn = makeEl("button", { bulkRestore: "true" });
          this._bySelector.set("[data-bulk-restore]", [restoreBtn]);
        }
        const rowMatches = [...this._html.matchAll(/<input\b[^>]*data-row-select="([^"]*)"[^>]*>/gi)];
        if (rowMatches.length) {
          this._bySelector.set(
            "[data-row-select]",
            rowMatches.map((m) => makeEl("input", { rowSelect: m[1] }))
          );
        }
      },
      querySelector(sel) {
        if (sel.startsWith("#")) return elementsById.get(sel.slice(1)) || null;
        const found = this._bySelector?.get(sel);
        return found?.[0] || null;
      },
      querySelectorAll(sel) {
        return this._bySelector?.get(sel) || [];
      }
    };
    if (el.id) elementsById.set(el.id, el);
    return el;
  };

  makeEl("div", { id: "modal-root" });
  makeEl("div", { id: "toast-region" });

  globalThis.document = {
    ...globalThis.document,
    activeElement: null,
    createElement: (tag) => makeEl(tag),
    querySelector: (sel) => {
      if (sel.startsWith("#")) return elementsById.get(sel.slice(1)) || null;
      return null;
    },
    querySelectorAll: () => []
  };

  return {
    elementsById,
    createContainer: () => makeEl("div"),
    getLastHtml: () => lastInnerHtml
  };
}

test("hasPermission và withDeletedQuery xử lý đúng quyền canRestore và query onlyDeleted", async () => {
  installBrowserShim();
  const { state, hasPermission, withDeletedQuery } = await import("../public/js/core.js");

  // Arrange - Admin luôn có mọi quyền
  state.user = { role: "Admin" };
  state.isPlatformAdmin = false;
  state.isCompanyAdmin = false;
  state.permissions = {};

  // Act & Assert
  assert.equal(hasPermission("distributors", "restore"), true);
  assert.equal(withDeletedQuery("/api/dms/distributors?page=1", true), "/api/dms/distributors?page=1&onlyDeleted=true");
  assert.equal(withDeletedQuery("/api/dms/distributors", false), "/api/dms/distributors");

  // Arrange - User thường phụ thuộc permissions.canRestore
  state.user = { role: "User" };
  state.permissions = {
    distributors: { canView: true, canCreate: false, canUpdate: false, canDelete: true, canRestore: false },
    outlets: { canView: true, canCreate: false, canUpdate: false, canDelete: true, canRestore: true }
  };

  assert.equal(hasPermission("distributors", "restore"), false);
  assert.equal(hasPermission("outlets", "restore"), true);
  assert.equal(hasPermission("products", "restore"), false);
});

test("renderDataTable ẩn bộ lọc Thùng rác khi user không có quyền canRestore và hiển thị đầy đủ + gọi API restore khi có quyền", async () => {
  const harness = createTrashTestHarness();
  const { state } = await import("../public/js/core.js");
  const { renderDataTable, trashFilterOptions, formatAuditAction } = await import("../public/js/ui-table.js");

  assert.equal(formatAuditAction("Restored"), "Khôi phục");

  const sampleRows = [
    {
      id: "11111111-1111-1111-1111-111111111111",
      code: "NPP-01",
      name: "NPP Thùng Rác",
      deletedAt: "2026-12-03T10:00:00Z",
      deletedBy: "admin"
    }
  ];

  // Case 1: User không có quyền canRestore -> không render [data-trash-filter]
  state.user = { role: "User" };
  state.isPlatformAdmin = false;
  state.isCompanyAdmin = false;
  state.permissions = { distributors: { canView: true, canRestore: false } };
  // Phase 3i: cờ thùng rác nằm trong state riêng của màn hình.
  const trashView = { filters: {} };
  globalThis.confirm = () => true;

  const containerDenied = harness.createContainer();
  renderDataTable(containerDenied, {
    rows: sampleRows,
    columns: [
      ["code", "Mã"],
      ["name", "Tên"]
    ],
    ...trashFilterOptions("distributors", () => {}, "", trashView)
  });
  assert.equal(containerDenied.querySelector("[data-trash-filter]"), null);
  assert.doesNotMatch(containerDenied.innerHTML, /Đã xóa \(thùng rác\)/);

  // Case 2: User có quyền canRestore -> render [data-trash-filter], chế độ Thùng rác render cột xóa và nút Khôi phục gọi POST /api/dms/restore
  state.permissions = { distributors: { canView: true, canRestore: true } };
  trashView.filters.showDeleted = true;

  const restoreCalls = [];
  globalThis.fetch = async (url, init = {}) => {
    restoreCalls.push({ url, method: init.method || "GET", body: init.body ? JSON.parse(init.body) : null });
    return {
      ok: true,
      status: 200,
      headers: { get: () => "application/json" },
      async json() { return { restoredCount: 1, restoredIds: ["11111111-1111-1111-1111-111111111111"] }; },
      async text() { return ""; }
    };
  };

  let refreshedCount = 0;
  const containerAllowed = harness.createContainer();
  renderDataTable(containerAllowed, {
    rows: sampleRows,
    columns: [
      ["code", "Mã"],
      ["name", "Tên"]
    ],
    ...trashFilterOptions("distributors", async () => { refreshedCount += 1; }, "", trashView)
  });

  // Assert trash dropdown & deleted columns appear
  assert.ok(containerAllowed.querySelector("[data-trash-filter]"));
  assert.match(containerAllowed.innerHTML, /Thời điểm xóa/);
  assert.match(containerAllowed.innerHTML, /Người xóa/);

  // Act - select deleted row & trigger Restore button
  const rowCheckbox = containerAllowed.querySelectorAll("[data-row-select]")[0];
  assert.ok(rowCheckbox);
  rowCheckbox.checked = true;
  await rowCheckbox.trigger("change");

  const bar = containerAllowed.querySelector("[data-action-bar]");
  assert.ok(bar);
  assert.match(bar.innerHTML, /Khôi phục/);
  const restoreBtn = bar.querySelector("[data-bulk-restore]");
  assert.ok(restoreBtn);
  await restoreBtn.trigger("click");

  // Assert - POST /api/dms/restore called accurately
  assert.equal(restoreCalls.length, 1);
  assert.equal(restoreCalls[0].url, "/api/dms/restore");
  assert.equal(restoreCalls[0].method, "POST");
  assert.equal(restoreCalls[0].body.resource, "distributors");
  assert.deepEqual(restoreCalls[0].body.ids, ["11111111-1111-1111-1111-111111111111"]);
  assert.equal(refreshedCount, 1);
});

test("Form phân quyền vai trò hiển thị cột Khôi phục (canRestore) và mọi từ khóa Thùng rác đã có bản dịch tiếng Anh", async () => {
  const rolesSrc = fs.readFileSync(path.join(process.cwd(), "public", "js", "views-crm-admin.js"), "utf8");
  assert.match(rolesSrc, /<th>Khôi phục<\/th>/);
  assert.match(rolesSrc, /data-act="canRestore"/);

  const i18nSrc = fs.readFileSync(path.join(process.cwd(), "public", "js", "i18n.js"), "utf8");
  assert.match(i18nSrc, /"Đã xóa \(thùng rác\)": "Deleted \(Trash\)"/);
  assert.match(i18nSrc, /"Khôi phục": "Restore"/);
});
