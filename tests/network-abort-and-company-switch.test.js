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
  innerHTML: "",
  textContent: "",
  remove() {}
});

const core = await import("../public/js/core.js");
const { state, api, isAbortError, mountPageView, loadCompaniesAndSettings, toast } = core;

function jsonResponse(body) {
  return { ok: true, status: 200, text: async () => JSON.stringify(body) };
}

/** fetch giả lập: giữ request đến khi được thả, và từ chối với AbortError khi tín hiệu hủy được kích hoạt. */
function installHeldFetch() {
  const calls = [];
  globalThis.fetch = (url, options = {}) => new Promise((resolve, reject) => {
    const call = { url: String(url), options, release: (body) => resolve(jsonResponse(body)) };
    calls.push(call);
    options.signal?.addEventListener?.("abort", () => {
      const error = new Error("The operation was aborted.");
      error.name = "AbortError";
      reject(error);
    });
  });
  return calls;
}

test("Request tải dữ liệu (GET) gắn tín hiệu của phiên render và bị hủy ở tầng mạng khi chuyển trang", async () => {
  // Chuẩn bị
  const originalFetch = globalThis.fetch;
  const calls = installHeldFetch();
  mountPageView(null);

  try {
    // Thực thi
    const pending = api("/api/dms/products?page=1&pageSize=50");
    const firstCall = calls[0];
    mountPageView(null);

    // Xác nhận
    await assert.rejects(pending, (error) => {
      assert.equal(isAbortError(error), true, "Lỗi phải được nhận diện là request bị hủy");
      assert.equal(error.message, "", "Request bị hủy không được mang thông báo lỗi để hiển thị");
      return true;
    });
    assert.ok(firstCall.options.signal, "fetch phải nhận được tín hiệu hủy");
    assert.equal(firstCall.options.signal.aborted, true, "Tín hiệu của phiên render cũ phải đã bị hủy");
    assert.equal("pageScoped" in firstCall.options, false, "Tùy chọn nội bộ không được truyền vào fetch");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Thao tác có side effect (POST) không bị hủy khi người dùng chuyển trang", async () => {
  // Chuẩn bị
  const originalFetch = globalThis.fetch;
  const calls = installHeldFetch();
  mountPageView(null);

  try {
    // Thực thi
    const pending = api("/api/dms/products", { method: "POST", body: { code: "SP01" } });
    mountPageView(null);
    calls[0].release({ id: "p-1" });

    // Xác nhận
    assert.deepEqual(await pending, { id: "p-1" }, "Request lưu dữ liệu phải chạy tới khi xong");
    assert.equal(calls[0].options.signal, undefined, "Request POST không được tự gắn tín hiệu hủy của trang");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Request GET khai báo pageScoped: false không bị hủy khi chuyển trang", async () => {
  // Chuẩn bị
  const originalFetch = globalThis.fetch;
  const calls = installHeldFetch();
  mountPageView(null);

  try {
    // Thực thi
    const pending = api("/api/dms/employees", { pageScoped: false });
    mountPageView(null);
    calls[0].release([{ id: "e-1" }]);

    // Xác nhận
    assert.deepEqual(await pending, [{ id: "e-1" }]);
    assert.equal(calls[0].options.signal, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Request dùng tín hiệu đã hủy sẵn bị từ chối ngay mà không gọi mạng", async () => {
  // Chuẩn bị
  const originalFetch = globalThis.fetch;
  const calls = installHeldFetch();
  const controller = new AbortController();
  controller.abort();

  try {
    // Thực thi và xác nhận
    await assert.rejects(api("/api/dms/products", { signal: controller.signal }), (error) => isAbortError(error));
    assert.equal(calls.length, 0, "Không được gửi request khi tín hiệu đã bị hủy");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Lỗi mạng thật vẫn hiển thị thông báo không kết nối được máy chủ", async () => {
  // Chuẩn bị
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  mountPageView(null);

  try {
    // Thực thi và xác nhận
    await assert.rejects(api("/api/dms/products"), (error) => {
      assert.equal(isAbortError(error), false);
      assert.match(error.message, /kết nối máy chủ/);
      return true;
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Đổi công ty liên tiếp hủy các request tải context của công ty trước ở tầng mạng", async () => {
  // Chuẩn bị
  const originalFetch = globalThis.fetch;
  const calls = installHeldFetch();
  state.token = "test-token";
  state.groupId = "";
  state.companyId = "comp-A";

  try {
    // Thực thi
    const loadOfCompanyA = loadCompaniesAndSettings();
    const callsOfCompanyA = calls.slice();
    state.companyId = "comp-B";
    const loadOfCompanyB = loadCompaniesAndSettings();
    const callsOfCompanyB = calls.slice(callsOfCompanyA.length);
    callsOfCompanyB.forEach((call) => {
      if (call.url.includes("/api/auth/me")) return call.release({ id: "user-1", permissions: {} });
      if (call.url.includes("/api/dms/company-modules")) return call.release({ enabledModules: ["crm.leads"] });
      if (call.url.includes("/api/dms/company-settings") || call.url.includes("/api/dms/navigation")) return call.release(null);
      return call.release([]);
    });

    // Xác nhận
    assert.equal(callsOfCompanyA.length > 0, true);
    assert.equal(callsOfCompanyA.every((call) => call.options.signal?.aborted === true), true,
      "Mọi request tải context của công ty A phải bị hủy ở tầng mạng");
    assert.equal(await loadOfCompanyA, false, "Lần tải của công ty cũ phải trả về không thành công");
    assert.equal(await loadOfCompanyB, true);
    assert.deepEqual(state.enabledModules, ["crm.leads"]);
  } finally {
    globalThis.fetch = originalFetch;
    state.token = null;
    state.companyId = "";
  }
});

test("Hàm toast không hiển thị thông báo rỗng của request bị hủy", () => {
  // Chuẩn bị
  const shown = [];
  const originalQuerySelector = globalThis.document.querySelector;
  globalThis.document.querySelector = (selector) => (selector === "#toast-region" ? { append: (item) => shown.push(item) } : null);

  try {
    // Thực thi
    toast("", "error");
    toast("   ", "error");
    toast(undefined, "error");
    toast("Đã lưu sản phẩm.", "success");

    // Xác nhận
    assert.equal(shown.length, 1, "Chỉ thông báo có nội dung mới được hiển thị");
    assert.match(shown[0].textContent, /Đã lưu sản phẩm/);
  } finally {
    globalThis.document.querySelector = originalQuerySelector;
  }
});

test("App shell chỉ thông báo đổi công ty thành công sau khi context tải xong", () => {
  // Chuẩn bị
  const appSource = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  const crmSource = readFileSync(new URL("../public/js/views-crm-admin.js", import.meta.url), "utf8");
  const switcherStart = appSource.indexOf('$("#company-switcher")?.addEventListener("change"');
  const switcherEnd = appSource.indexOf("});", switcherStart);
  const switcherHandler = appSource.slice(switcherStart, switcherEnd);

  // Xác nhận
  assert.notEqual(switcherStart, -1, "Phải có bộ xử lý đổi công ty");
  assert.doesNotMatch(switcherHandler, /toast\(/, "Không được thông báo trước khi biết kết quả tải context");
  assert.match(switcherHandler, /notifyWorkspaceSwitchResult\(loaded/);
  assert.match(appSource, /function notifyWorkspaceSwitchResult\(loaded, switchedToGroup\) \{\s*if \(loaded\)/);
  assert.match(appSource, /"yourdms:workspace-switched"/);
  assert.doesNotMatch(crmSource, /toast\("Đã chuyển công ty làm việc\.", "success"\)/,
    "Màn hình Công ty không được tự thông báo thành công khi chưa kiểm tra kết quả tải");
  assert.match(crmSource, /const loaded = await loadCompaniesAndSettings\(\);\s*\/\/[^\n]*\n\s*document\.dispatchEvent\(new CustomEvent\("yourdms:workspace-switched"/);
});
