import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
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
const { state, api, isViewActive, mountPageView } = core;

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

test("Hàm isViewActive chỉ trả về true cho khung trang của lần render mới nhất", () => {
  // Chuẩn bị
  const host = createHostStub();

  // Thực thi
  const first = mountPageView(host);
  const firstActiveBeforeRemount = isViewActive(first.view);
  const second = mountPageView(host);

  // Xác nhận
  assert.equal(firstActiveBeforeRemount, true, "Khung trang vừa mở phải đang hoạt động");
  assert.equal(isViewActive(first.view), false, "Mở lại cùng màn hình thì khung cũ không còn hoạt động");
  assert.equal(isViewActive(second.view), true);
  assert.equal(isViewActive(null), false);
  assert.equal(isViewActive(undefined), false);
});

test("Hàm isViewActive trả về false khi phần tử đã tách khỏi DOM", () => {
  // Chuẩn bị
  const { view } = mountPageView(createHostStub());

  // Thực thi
  view.isConnected = false;

  // Xác nhận
  assert.equal(isViewActive(view), false);
});

test("Hàm isViewActive dùng phiên render của khung trang chứa phần tử con", () => {
  // Chuẩn bị
  const host = createHostStub();
  const { view } = mountPageView(host);
  const childRegion = { isConnected: true, dataset: {}, closest: (selector) => (selector === ".page-view" ? view : null) };

  // Thực thi
  const activeBefore = isViewActive(childRegion);
  mountPageView(host);

  // Xác nhận
  assert.equal(activeBefore, true);
  assert.equal(isViewActive(childRegion), false, "Phần tử con của khung trang cũ cũng phải bị coi là không hoạt động");
});

test("Mở lại cùng màn hình khi request cũ chưa xong: màn hình cũ không ghi vào phần tử cùng id của màn hình mới", async () => {
  // Chuẩn bị: mô phỏng mẫu loader trong views-*.js, lỗi request bị nuốt bằng .catch(() => []) rồi tra cứu phần tử toàn cục.
  const originalFetch = globalThis.fetch;
  const originalQuerySelector = globalThis.document.querySelector;
  const host = createHostStub();
  const sharedRegionOfNewView = { innerHTML: "" };
  const heldResponses = [];
  globalThis.document.querySelector = (selector) => (selector === "#order-region" ? sharedRegionOfNewView : null);
  globalThis.fetch = (url) => new Promise((resolve) => heldResponses.push({ url: String(url), release: (body) => resolve(jsonResponse(body)) }));
  state.pageData = [];

  async function renderOrdersLikeView(content, label) {
    const rows = await api(`/api/dms/orders?label=${label}`).catch(() => []);
    if (!isViewActive(content)) return;
    state.pageData = rows;
    globalThis.document.querySelector("#order-region").innerHTML = `Màn hình ${label}: ${rows.length} dòng`;
  }

  try {
    // Thực thi
    const oldView = mountPageView(host).view;
    const oldRender = renderOrdersLikeView(oldView, "cũ");
    const newView = mountPageView(host).view;
    const newRender = renderOrdersLikeView(newView, "mới");
    heldResponses[1].release([{ id: "don-moi" }]);
    await newRender;
    heldResponses[0].release([{ id: "don-cu-1" }, { id: "don-cu-2" }]);
    await oldRender;

    // Xác nhận
    assert.equal(sharedRegionOfNewView.innerHTML, "Màn hình mới: 1 dòng", "Màn hình cũ không được ghi đè phần tử của màn hình mới");
    assert.deepEqual(state.pageData, [{ id: "don-moi" }], "Màn hình cũ không được ghi đè state dùng chung");
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.document.querySelector = originalQuerySelector;
    state.pageData = [];
  }
});

test("Các hàm tải danh sách trong views-*.js mở lượt tải theo màn hình và kiểm tra lượt tải ngay sau khi chờ API", () => {
  // Chuẩn bị
  const viewDir = new URL("../public/js/", import.meta.url);
  const viewFiles = readdirSync(viewDir).filter((name) => /^views-.*\.js$/.test(name));
  const missing = [];
  const loaderPattern = /(?:async function (load\w*)\s*\(|const (load\w*) = async\b)/g;

  for (const fileName of viewFiles) {
    const source = readFileSync(new URL(fileName, viewDir), "utf8");
    // Thực thi: mỗi loader mở lượt tải bằng beginViewLoad, và câu lệnh đầu tiên chờ API phải được theo sau bởi guard của lượt tải.
    for (const match of source.matchAll(loaderPattern)) {
      const loaderName = match[1] || match[2];
      if (loaderName === "loadWards") continue; // Bộ chọn tỉnh/phường dùng requestSeq riêng, không phụ thuộc khung trang.
      const body = source.slice(match.index, match.index + 1500);
      const openLine = body.split("\n")[1] || "";
      if (!openLine.trim().startsWith(`const loadTicket = beginViewLoad(content, "${loaderName}");`)) {
        missing.push(`${fileName}:${loaderName} (thiếu beginViewLoad)`);
      }
      const awaitIndex = body.search(/await (?:api|Promise\.all)\(/);
      if (awaitIndex < 0) continue;
      const afterAwait = body.slice(awaitIndex);
      const statementEnd = afterAwait.search(/;\s*\n/);
      const nextLines = afterAwait.slice(statementEnd + 1, statementEnd + 120);
      if (!/^\s*if \(!loadTicket\.isCurrent\(\)\) return;/.test(nextLines)) missing.push(`${fileName}:${loaderName} (thiếu guard sau await)`);
    }
    if (/isViewActive\(content\)/.test(source)) {
      assert.match(source, /import \{[^}]*\bisViewActive\b[^}]*\} from "\.\/core\.js";/, `${fileName} phải import isViewActive`);
    }
    if (/beginViewLoad\(/.test(source)) {
      assert.match(source, /import \{[^}]*\bbeginViewLoad\b[^}]*\} from "\.\/core\.js";/, `${fileName} phải import beginViewLoad`);
    }
  }

  // Xác nhận
  assert.deepEqual(missing, [], "Loader thiếu kiểm tra màn hình còn hoạt động sau khi chờ API");
});

test("App shell bỏ qua lỗi hủy request của màn hình cũ khi render trang", () => {
  // Chuẩn bị
  const appSource = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");

  // Xác nhận
  assert.match(appSource, /return await renderPageContent\(content\);\s*\} catch \(error\) \{[\s\S]{0,200}if \(isAbortError\(error\) \|\| !isViewActive\(content\)\) return undefined;\s*throw error;/);
});
