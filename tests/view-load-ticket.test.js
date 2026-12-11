import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installBrowserShim } from "./helpers/dom-shim.js";

// Chuẩn bị môi trường trình duyệt giả lập trước khi nạp mô-đun lõi.
installBrowserShim();
globalThis.document.documentElement.dataset = {};
globalThis.document.createElement = (tagName) => ({
  tagName: String(tagName).toUpperCase(),
  className: "",
  dataset: {},
  innerHTML: ""
});

const core = await import("../public/js/core.js");
const { state, api, beginViewLoad, isAbortError, mountPageView, reloadWorkspaceContext } = core;

function createHostStub() {
  return {
    children: [],
    replaceChildren(...nodes) {
      this.children = nodes;
    }
  };
}

function jsonResponse(body) {
  return { ok: true, status: 200, text: async () => JSON.stringify(body) };
}

/** fetch giả lập: giữ request đến khi được thả, từ chối với AbortError khi tín hiệu hủy được kích hoạt. */
function installHeldFetch() {
  const calls = [];
  globalThis.fetch = (url, options = {}) => new Promise((resolve, reject) => {
    calls.push({ url: String(url), options, release: (body) => resolve(jsonResponse(body)) });
    options.signal?.addEventListener?.("abort", () => {
      const error = new Error("The operation was aborted.");
      error.name = "AbortError";
      reject(error);
    });
  });
  return calls;
}

test("Lượt tải mới trong cùng màn hình hủy lượt tải trước ở tầng mạng và chỉ lượt mới được ghi kết quả", async () => {
  // Chuẩn bị: mô phỏng người dùng bấm sang trang 2 rồi trang 3 liên tiếp trên cùng một màn hình.
  const originalFetch = globalThis.fetch;
  const calls = installHeldFetch();
  const { view } = mountPageView(createHostStub());
  const rendered = [];

  async function load(pageNumber) {
    const loadTicket = beginViewLoad(view, "load");
    const rows = await api(`/api/dms/orders?page=${pageNumber}`, { signal: loadTicket.signal }).catch(() => null);
    if (!loadTicket.isCurrent()) return;
    rendered.push({ pageNumber, rows });
  }

  try {
    // Thực thi
    const loadPage2 = load(2);
    const loadPage3 = load(3);
    calls[1].release([{ id: "trang-3" }]);
    await Promise.all([loadPage2, loadPage3]);

    // Xác nhận
    assert.equal(calls[0].options.signal.aborted, true, "Request của lượt tải trước phải bị hủy ở tầng mạng");
    assert.equal(calls[1].options.signal.aborted, false);
    assert.deepEqual(rendered, [{ pageNumber: 3, rows: [{ id: "trang-3" }] }], "Chỉ kết quả của lượt tải mới nhất được hiển thị");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Lượt tải theo khóa khác nhau trên cùng màn hình không hủy lẫn nhau", () => {
  // Chuẩn bị
  const { view } = mountPageView(createHostStub());

  // Thực thi
  const flowsTicket = beginViewLoad(view, "loadFlows");
  const logsTicket = beginViewLoad(view, "loadLogs");

  // Xác nhận
  assert.equal(flowsTicket.isCurrent(), true);
  assert.equal(logsTicket.isCurrent(), true);
  assert.equal(flowsTicket.signal.aborted, false);
});

test("Chuyển trang hủy mọi lượt tải của màn hình cũ", async () => {
  // Chuẩn bị
  const originalFetch = globalThis.fetch;
  const calls = installHeldFetch();
  const host = createHostStub();
  const { view } = mountPageView(host);
  const loadTicket = beginViewLoad(view, "load");

  try {
    // Thực thi
    const pending = api("/api/dms/products", { signal: loadTicket.signal });
    mountPageView(host);

    // Xác nhận
    await assert.rejects(pending, (error) => isAbortError(error));
    assert.equal(calls[0].options.signal.aborted, true);
    assert.equal(loadTicket.isCurrent(), false, "Lượt tải của màn hình cũ không còn hợp lệ");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Hàm reloadWorkspaceContext phát sự kiện để app shell xử lý khi không tải được context", async () => {
  // Chuẩn bị
  const originalFetch = globalThis.fetch;
  const events = [];
  globalThis.CustomEvent ??= class CustomEvent { constructor(type, init = {}) { this.type = type; this.detail = init.detail; } };
  globalThis.document.addEventListener("yourdms:workspace-reloaded", (event) => events.push(event.detail));
  globalThis.fetch = async (url) => {
    if (String(url).includes("/api/dms/company-modules")) {
      return { ok: false, status: 500, text: async () => JSON.stringify({ message: "Lỗi máy chủ" }) };
    }
    return jsonResponse(String(url).includes("/api/auth/me") ? { id: "user-1", permissions: {} } : []);
  };
  state.token = "test-token";
  state.groupId = "";
  state.companyId = "comp-A";

  try {
    // Thực thi
    const loaded = await reloadWorkspaceContext();

    // Xác nhận
    assert.equal(loaded, false, "Nơi gọi phải nhận false để dừng render màn hình");
    assert.equal(state.contextStatus, "unavailable");
    assert.deepEqual(events, [{ loaded: false }]);
  } finally {
    globalThis.fetch = originalFetch;
    state.token = null;
    state.companyId = "";
  }
});

test("Màn hình quản trị dừng render khi tải lại context không thành công", () => {
  // Chuẩn bị
  const crmSource = readFileSync(new URL("../public/js/views-crm-admin.js", import.meta.url), "utf8");
  const themeSource = readFileSync(new URL("../public/js/theme.js", import.meta.url), "utf8");
  const appSource = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");

  // Xác nhận
  assert.doesNotMatch(crmSource, /^\s*await loadCompaniesAndSettings\(\);/m,
    "Không được bỏ qua kết quả tải context sau thao tác quản trị");
  assert.match(crmSource, /openCompanyModulesModal\(row\.id, row\.name, async \(\) => \{\s*if \(!\(await reloadWorkspaceContext\(\)\)\) return;/,
    "Nút Phân hệ ở màn hình Công ty phải kiểm tra kết quả tải context");
  assert.doesNotMatch(crmSource, /toast\("Đã chuyển sang góc nhìn toàn tập đoàn\."/,
    "Chuyển sang góc nhìn tập đoàn không được báo thành công trước khi biết kết quả");
  assert.match(themeSource, /await reloadWorkspaceContext\(\);/);
  assert.match(appSource, /"yourdms:workspace-reloaded"/);
});
