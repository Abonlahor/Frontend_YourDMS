import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { installBrowserShim } from "./helpers/dom-shim.js";

installBrowserShim();

const { api, state } = await import("../public/js/core.js");
const { LAYOUT_PRESETS, applyThemeConfig, renderCompanyLogoBox } = await import("../public/js/theme.js");

test("renderCompanyLogoBox renders custom company logo, safe fallback initials, and group emblem", () => {
  const withImg = renderCompanyLogoBox({ code: "KC-VN", name: "King Coffee", logoUrl: "https://cdn.test/kc.png" }, "xl");
  assert.match(withImg, /<img src="https:\/\/cdn\.test\/kc\.png"/);
  assert.match(withImg, /company-logo-xl/);

  const fallback = renderCompanyLogoBox({ code: "BEV", name: "Beverage Co", logoUrl: "javascript:alert(1)" }, "md");
  assert.doesNotMatch(fallback, /<img/);
  assert.match(fallback, />BE<\/span>/);

  const groupEmblem = renderCompanyLogoBox({ code: "TNI", name: "Tập đoàn TNI" }, "sm", "", true);
  assert.match(groupEmblem, /company-logo-group/);
  assert.match(groupEmblem, /<svg/);
});

test("applyThemeConfig standardizes system strictly to Bento Executive layout", () => {
  assert.equal(LAYOUT_PRESETS.length, 1);
  assert.equal(LAYOUT_PRESETS[0].id, "bento");

  const forcedBento = applyThemeConfig({ layoutPreset: "topnav", themePreset: "teal", themeMode: "dark" }, "c1", false);
  assert.equal(forcedBento.layoutPreset, "bento");
  assert.equal(globalThis.document.documentElement.dataset.layout, "bento");
  assert.equal(globalThis.document.documentElement.dataset.themeMode, "dark");
});

test("Bento Executive shell, table-only lists with 50/100/200 pagination, and Sell-out/Cutoff policy controls are wired", () => {
  const html = fs.readFileSync(path.resolve("public/index.html"), "utf8");
  assert.match(html, /id="sidebar-collapse-btn"/);
  assert.match(html, /id="topbar-cmd-search"/);
  assert.match(html, /id="topbar-company-logo"/);
  assert.match(html, /id="topbar-scope-badge"/);
  assert.doesNotMatch(html, /id="top-nav-bar"/);

  const distSrc = fs.readFileSync(path.resolve("public/js/views-distribution.js"), "utf8");
  assert.doesNotMatch(distSrc, /data-dist-view=/);
  assert.doesNotMatch(distSrc, /renderLogoPickerHtml/);

  const commSrc = fs.readFileSync(path.resolve("public/js/views-commerce.js"), "utf8");
  assert.doesNotMatch(commSrc, /data-prod-view=/);
  assert.match(commSrc, /imageUrl/);

  const tableSrc = fs.readFileSync(path.resolve("public/js/ui-table.js"), "utf8");
  assert.match(tableSrc, /data-page-size-select/);
  assert.match(tableSrc, /\[50,\s*100,\s*200\]/);

  const adminSrc = fs.readFileSync(path.resolve("public/js/views-crm-admin.js"), "utf8");
  assert.doesNotMatch(adminSrc, /data-comp-view=/);
  assert.match(adminSrc, /name="sellOutAutoCancelHours"/);
  assert.match(adminSrc, /name="salesPeriodCutoffDay"/);
  assert.match(adminSrc, /name="salesPeriodCutoffHour"/);
  assert.match(adminSrc, /company-groups\/\$\{encodeURIComponent\(grp\.id\)\}\/policies/);
});

test("api() sends X-Company-Group-Id in group context and X-Company-Id in company context", async () => {
  const seenHeaders = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    seenHeaders.push(init.headers);
    return { ok: true, status: 200, text: async () => "[]" };
  };

  try {
    state.token = "tok";
    state.groupId = "grp-123";
    state.companyId = "comp-999";
    await api("/api/dms/products");
    assert.equal(seenHeaders[0]["X-Company-Group-Id"], "grp-123");
    assert.equal(seenHeaders[0]["X-Company-Id"], undefined);

    state.groupId = "";
    state.companyId = "comp-999";
    await api("/api/dms/products");
    assert.equal(seenHeaders[1]["X-Company-Id"], "comp-999");
    assert.equal(seenHeaders[1]["X-Company-Group-Id"], undefined);
  } finally {
    globalThis.fetch = originalFetch;
    state.token = null;
    state.groupId = "";
    state.companyId = "";
  }
});

test("server.js forwards x-company-group-id header to backend API", () => {
  const serverSrc = fs.readFileSync(path.resolve("server.js"), "utf8");
  assert.match(serverSrc, /"x-company-group-id"/);
});
