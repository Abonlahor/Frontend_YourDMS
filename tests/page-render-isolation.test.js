import test from "node:test";
import assert from "node:assert/strict";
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
const { state, mountPageView, isCurrentPageRequest, loadCompaniesAndSettings, hasPermission } = core;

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

test("Hàm mountPageView thay khung trang mới cho mỗi lần render và tách khung trang cũ khỏi màn hình", () => {
  // Chuẩn bị
  const host = createHostStub();

  // Thực thi
  const first = mountPageView(host);
  const second = mountPageView(host);
  first.view.innerHTML = "<p>Dữ liệu của màn hình cũ</p>";

  // Xác nhận
  assert.equal(host.children.length, 1, "Vùng nội dung chỉ được chứa đúng một khung trang");
  assert.equal(host.children[0], second.view, "Khung trang hiện tại phải là khung của lần render mới nhất");
  assert.notEqual(host.children[0], first.view, "Khung trang cũ phải bị tách khỏi màn hình");
  assert.equal(host.children[0].innerHTML, "", "Request cũ ghi vào khung cũ không được làm thay đổi màn hình hiện tại");
  assert.equal(second.view.className, "page-view");
  assert.equal(second.view.dataset.renderVersion, String(second.version));
  assert.equal(isCurrentPageRequest(first.version), false);
  assert.equal(isCurrentPageRequest(second.version), true);
  assert.equal(first.signal.aborted, true, "Tín hiệu hủy của lần render cũ phải ở trạng thái đã hủy");
  assert.equal(second.signal.aborted, false);
});

test("Hàm mountPageView không phát sinh lỗi khi không có vùng nội dung và vẫn mở phiên render mới", () => {
  // Chuẩn bị
  const previousVersion = state.pageRenderVersion;

  // Thực thi
  const result = mountPageView(null);

  // Xác nhận
  assert.equal(result.view, null);
  assert.equal(result.version, previousVersion + 1);
  assert.equal(isCurrentPageRequest(result.version), true);
});

test("Hàm loadCompaniesAndSettings bỏ qua phản hồi của công ty cũ khi người dùng đổi sang công ty khác giữa chừng", async () => {
  // Chuẩn bị
  const originalFetch = globalThis.fetch;
  const heldResponsesOfCompanyA = [];
  const modulesByCompany = {
    "comp-A": { enabledModules: ["channel.gt"] },
    "comp-B": { enabledModules: ["crm.leads"] }
  };
  const buildBody = (url, companyId) => {
    if (url.includes("/api/auth/me")) return { id: "user-1", permissions: {} };
    if (url.includes("/api/platform/companies")) return [{ id: "comp-A", code: "A", name: "Công ty A" }, { id: "comp-B", code: "B", name: "Công ty B" }];
    if (url.includes("/api/dms/company-modules")) return modulesByCompany[companyId];
    if (url.includes("/api/dms/company-settings") || url.includes("/api/dms/navigation")) return null;
    return [];
  };
  globalThis.fetch = (url, options) => {
    const companyId = options?.headers?.["X-Company-Id"];
    const response = jsonResponse(buildBody(String(url), companyId));
    if (companyId === "comp-A") {
      return new Promise((resolve) => heldResponsesOfCompanyA.push(() => resolve(response)));
    }
    return Promise.resolve(response);
  };
  state.token = "test-token";
  state.groupId = "";
  state.companyId = "comp-A";

  try {
    // Thực thi
    const loadOfCompanyA = loadCompaniesAndSettings();
    state.companyId = "comp-B";
    const resultOfCompanyB = await loadCompaniesAndSettings();
    heldResponsesOfCompanyA.forEach((release) => release());
    const resultOfCompanyA = await loadOfCompanyA;

    // Xác nhận
    assert.equal(heldResponsesOfCompanyA.length > 0, true, "Phải có request của công ty A đang chờ");
    assert.equal(resultOfCompanyB, true);
    assert.equal(resultOfCompanyA, false, "Phản hồi của công ty cũ phải bị bỏ qua");
    assert.deepEqual(state.enabledModules, ["crm.leads"], "Phân hệ của công ty B không được bị công ty A ghi đè");
    assert.equal(state.contextStatus, "ready");
  } finally {
    globalThis.fetch = originalFetch;
    state.token = null;
    state.companyId = "";
  }
});

test("Hàm loadCompaniesAndSettings chuyển trạng thái không khả dụng khi không tải được cấu hình phân hệ", async () => {
  // Chuẩn bị
  const originalFetch = globalThis.fetch;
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
    const loaded = await loadCompaniesAndSettings();

    // Xác nhận
    assert.equal(loaded, false);
    assert.equal(state.contextStatus, "unavailable");
    assert.equal(state.enabledModules, null, "Không được giữ lại danh sách phân hệ của lần tải trước");
    assert.match(state.contextError, /phân hệ/);
  } finally {
    globalThis.fetch = originalFetch;
    state.token = null;
    state.companyId = "";
  }
});

test("Hàm hasPermission ở chế độ xem toàn tập đoàn không tự động cấp quyền xem khi ma trận quyền không cho phép", () => {
  // Chuẩn bị
  const previousUser = state.user;
  const previousPermissions = state.permissions;
  state.user = { role: "User", isPlatformAdmin: false, isCompanyAdmin: false };
  state.permissions = { products: { canSee: true, canView: true } };
  state.groupId = "group-1";

  try {
    // Thực thi và xác nhận
    assert.equal(hasPermission("products", "view"), true);
    assert.equal(hasPermission("orders", "view"), false, "Chế độ tập đoàn không được mở quyền xem tài nguyên chưa được cấp");
    assert.equal(hasPermission("orders", "see"), false);
  } finally {
    state.user = previousUser;
    state.permissions = previousPermissions;
    state.groupId = "";
  }
});
