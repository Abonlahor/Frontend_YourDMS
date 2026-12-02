import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { installBrowserShim } from "./helpers/dom-shim.js";

installBrowserShim();

const { state } = await import("../public/js/core.js");
const { renderCommercePage } = await import("../public/js/views-commerce.js");

const PUBLIC_DIR = path.resolve("public");

test("styles.css isolates .field input sizing from checkboxes and standardizes tick controls", () => {
  const css = fs.readFileSync(path.join(PUBLIC_DIR, "styles.css"), "utf8");
  assert.match(css, /\.field input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\)/);
  assert.doesNotMatch(css, /^\.field input,/m);
  assert.match(css, /\.switch-card input\[type="checkbox"\]\s*\{[^}]*flex:\s*0 0 17px/s);
  assert.match(css, /\.check-inline input\[type="checkbox"\]\s*\{[^}]*flex:\s*0 0 17px/s);
  assert.match(css, /\.perm-table th:not\(:first-child\),\s*\.perm-table td:not\(:first-child\)\s*\{\s*text-align:\s*center/s);
});

test("no JS view wraps checkboxes directly in <label class=\"field\">", () => {
  const jsFiles = fs.readdirSync(path.join(PUBLIC_DIR, "js")).filter((f) => f.endsWith(".js"));
  for (const file of jsFiles) {
    const src = fs.readFileSync(path.join(PUBLIC_DIR, "js", file), "utf8");
    assert.doesNotMatch(
      src,
      /<label\s+class="field[^"]*"[^>]*>\s*<input\s+type="checkbox"/i,
      `${file} should use .switch-card or .check-inline instead of <label class="field">`
    );
  }
});

test("products and inventory screens render Combo (Phantom BOM) products and dynamic combo stock", async () => {
  const byId = new Map();
  let lastHtml = "";
  const makeNode = (id = "") => {
    let html = "";
    return {
      id,
      value: "all",
      hidden: false,
      disabled: false,
      style: {},
      children: [],
      get innerHTML() { return html; },
      set innerHTML(v) {
        html = String(v || "");
        for (const m of html.matchAll(/\bid="([^"]+)"/g)) {
          if (!byId.has(`#${m[1]}`)) byId.set(`#${m[1]}`, makeNode(m[1]));
        }
      },
      addEventListener() {},
      querySelectorAll() { return []; },
      querySelector(sel) { return byId.get(sel) || null; }
    };
  };
  const content = {
    get innerHTML() { return lastHtml; },
    set innerHTML(html) {
      lastHtml = String(html || "");
      for (const m of lastHtml.matchAll(/\bid="([^"]+)"/g)) {
        if (!byId.has(`#${m[1]}`)) byId.set(`#${m[1]}`, makeNode(m[1]));
      }
    },
    querySelector(sel) {
      if (!byId.has(sel)) byId.set(sel, makeNode(sel.slice(1)));
      return byId.get(sel);
    }
  };

  globalThis.document.querySelector = (sel) => {
    if (!byId.has(sel)) byId.set(sel, makeNode(sel.slice(1)));
    return byId.get(sel);
  };
  globalThis.document.querySelectorAll = () => [];

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const s = String(url);
    if (s.includes("/api/dms/products")) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify([
          {
            id: "combo-1",
            sku: "CB-SANG-TAO",
            name: "Combo Sáng Tạo",
            unit: "Combo",
            currency: "VND",
            listPrice: 140000,
            isCombo: true,
            comboItems: [
              { componentProductId: "p1", componentSku: "SKU-CAFE", componentName: "Cà phê", quantity: 2 },
              { componentProductId: "p2", componentSku: "SKU-SUA", componentName: "Sữa", quantity: 3 }
            ],
            isAvailableForSellIn: false,
            isAvailableForSellOut: true
          }
        ])
      };
    }
    if (s.includes("/api/dms/distributors")) {
      return { ok: true, status: 200, text: async () => JSON.stringify([{ id: "d1", name: "NPP 1", code: "NPP1" }]) };
    }
    if (s.includes("/api/dms/inventory/combos")) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify([
          {
            comboProductId: "combo-1",
            sku: "CB-SANG-TAO",
            name: "Combo Sáng Tạo",
            unit: "Combo",
            availableComboQuantity: 4,
            components: [
              { componentProductId: "p1", sku: "SKU-CAFE", name: "Cà phê", requiredPerCombo: 2, availableQuantity: 10, possibleCombos: 5 },
              { componentProductId: "p2", sku: "SKU-SUA", name: "Sữa", requiredPerCombo: 3, availableQuantity: 12, possibleCombos: 4 }
            ]
          }
        ])
      };
    }
    if (s.includes("/api/dms/inventory")) {
      return { ok: true, status: 200, text: async () => "[]" };
    }
    return { ok: true, status: 200, text: async () => "[]" };
  };

  try {
    state.tab = "products";
    state.filters = {};
    await renderCommercePage("products", content);
    const prodHtml = byId.get("#prod-region").innerHTML;
    assert.match(prodHtml, /CB-SANG-TAO/);
    assert.match(prodHtml, /SKU-CAFE × 2/);
    assert.match(prodHtml, /Định mức combo/);

    state.tab = "stock";
    state.selectedDistributorId = "d1";
    await renderCommercePage("inventory", content);
    const comboSectionHtml = byId.get("#inv-combo-section").innerHTML;
    const comboTableHtml = byId.get("#inv-combo-table").innerHTML;
    assert.match(comboSectionHtml, /Tồn khả dụng sản phẩm combo/);
    assert.match(comboTableHtml, /CB-SANG-TAO/);
    assert.match(comboTableHtml, /SKU-SUA \(cần 3, khả dụng 12 → 4 combo\)/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("QA fixes: responsive CSS rules, synchronous search callbacks, and BE constraint guards", () => {
  const css = fs.readFileSync(path.join(PUBLIC_DIR, "styles.css"), "utf8");
  assert.match(css, /\.toolbar-left \.field\s*\{/);
  assert.match(css, /@media \(max-width: 620px\)[\s\S]*\.line-item-row/);

  const commerceSrc = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-commerce.js"), "utf8");
  const crmAdminSrc = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-crm-admin.js"), "utf8");
  const distSrc = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-distribution.js"), "utf8");

  // All search callbacks either redraw synchronously with cb() or trigger server-side search via onServerSearch
  for (const src of [commerceSrc, crmAdminSrc, distSrc]) {
    const localMatches = [...src.matchAll(/onSearch:\s*\([^)]*\)\s*=>\s*\{([^}]*)\}/g)];
    const serverMatches = [...src.matchAll(/onServerSearch:\s*\([^)]*\)\s*=>\s*\{([^}]*)\}/g)];
    assert.ok(localMatches.length + serverMatches.length > 0);
    for (const m of localMatches) {
      assert.doesNotMatch(m[1], /\bload\(|render[A-Z]\w*\(/, `onSearch must redraw locally: ${m[0]}`);
      assert.match(m[1], /\bcb\(\)/, `onSearch must call cb() to preserve focus: ${m[0]}`);
    }
    for (const m of serverMatches) {
      assert.match(m[1], /state\.pageNumber\s*=\s*1/, `onServerSearch must reset pageNumber to 1: ${m[0]}`);
    }
  }

  // Visit plan MCP uses checkboxes synced with visitsPerPeriod and omits routeId/mcp-vpp inputs
  assert.doesNotMatch(commerceSrc, /id="mcp-days"\s+multiple/);
  assert.doesNotMatch(commerceSrc, /id="mcp-vpp"/);
  assert.doesNotMatch(commerceSrc, /name="routeId"/);
  assert.match(commerceSrc, /visitsPerPeriod:\s*preferredDays\.length/);
  assert.match(commerceSrc, /\/api\/dms\/orders\?orderType=SellOut&outletId=/);

  // CRM Leads avoid native prompt() and lock default currency unset
  assert.doesNotMatch(crmAdminSrc, /\bprompt\(/);
  assert.match(crmAdminSrc, /isLockedDefault/);
  assert.match(crmAdminSrc, /id="settings-error"/);
});

test("biểu mẫu CTKM ghi rõ ý nghĩa các ngưỡng SKU và số lượng quà tặng", () => {
  const commerceSrc = fs.readFileSync(path.join(PUBLIC_DIR, "js", "views-commerce.js"), "utf8");
  const css = fs.readFileSync(path.join(PUBLIC_DIR, "styles.css"), "utf8");

  assert.match(commerceSrc, /t\("Số lượng mua tối thiểu"\)/);
  assert.match(commerceSrc, /t\("Giá trị mua tối thiểu"\)/);
  assert.match(commerceSrc, /t\("Số lượng quà tặng"\)/);
  assert.match(commerceSrc, /Tắt chế độ mua kèm combo:[\s\S]*Mỗi SKU cần có ít nhất một ngưỡng lớn hơn 0\./);
  assert.match(css, /\.line-item-row\.promo-rule-row[\s\S]*grid-template-columns/);
  assert.match(css, /\.line-item-row\.promo-rule-row,\s*\.line-item-row\.promo-reward-row\s*\{\s*grid-template-columns:\s*1fr;/);
});
