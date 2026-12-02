import test from "node:test";
import assert from "node:assert/strict";
import { installBrowserShim } from "./helpers/dom-shim.js";

installBrowserShim();

const { navigationGroups } = await import("../public/js/pages-config.js");
const { getLang, setLang, t } = await import("../public/js/i18n.js");
const { state } = await import("../public/js/core.js");
const { renderCommercePage } = await import("../public/js/views-commerce.js");

test("navigationGroups separates catalog (products, attributes, pricing) from sales & inventory", () => {
  const pinned = navigationGroups.find((g) => g.id === "pinned");
  assert.ok(pinned.items.some((i) => i.id === "overview"));
  assert.ok(!pinned.items.some((i) => i.id === "sales-report"));

  const catalog = navigationGroups.find((g) => g.id === "catalog");
  assert.equal(catalog.label, "Sản phẩm & bảng giá");
  assert.deepEqual(catalog.items.map((i) => i.id), ["products", "product-attributes", "prices"]);

  const commerce = navigationGroups.find((g) => g.id === "commerce");
  assert.equal(commerce.label, "Bán hàng & kho");
  assert.deepEqual(commerce.items.map((i) => i.id), ["sellin", "sellout", "promotions", "inventory", "invoices"]);
});

test("i18n translates product variant and multi-industry attribute labels", () => {
  setLang("en");
  try {
    assert.equal(getLang(), "en");
    assert.equal(t("Thuộc tính & biến thể"), "Attributes & variants");
    assert.equal(t("Thuộc tính đa ngành"), "Multi-industry attributes");
    assert.equal(t("Sản phẩm gốc (có biến thể)"), "Variant template");
    assert.equal(t("Bảng giá NPP"), "Distributor pricing");
  } finally {
    setLang("vi");
  }
});

test("renderCommercePage renders multi-industry product attributes and variant templates cleanly", async () => {
  const byId = new Map();
  let lastHtml = "";
  const makeNode = () => ({
    innerHTML: "",
    textContent: "",
    value: "all",
    hidden: false,
    disabled: false,
    addEventListener() {},
    querySelectorAll() { return []; },
    querySelector() { return null; }
  });
  const content = {
    get innerHTML() { return lastHtml; },
    set innerHTML(html) {
      lastHtml = String(html || "");
      for (const m of lastHtml.matchAll(/\bid="([^"]+)"/g)) {
        if (!byId.has(`#${m[1]}`)) byId.set(`#${m[1]}`, makeNode());
      }
    },
    querySelector(sel) {
      if (!byId.has(sel)) byId.set(sel, makeNode());
      return byId.get(sel);
    }
  };

  globalThis.document.querySelector = (sel) => {
    if (!byId.has(sel)) byId.set(sel, makeNode());
    return byId.get(sel);
  };
  globalThis.document.querySelectorAll = () => [];

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes("/api/dms/product-attributes")) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify([
          {
            id: "attr-1",
            code: "COLOR",
            name: "Màu sắc",
            industry: "Thời trang",
            displayOrder: 1,
            values: [{ id: "v1", code: "DEN", value: "Đen" }, { id: "v2", code: "TRANG", value: "Trắng" }]
          }
        ])
      };
    }
    if (String(url).includes("/api/dms/products")) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify([
          {
            id: "prod-tpl",
            sku: "AO-POLO",
            name: "Áo Polo",
            category: "Thời trang",
            unit: "Cái",
            currency: "VND",
            listPrice: 250000,
            isVariantTemplate: true,
            variantCount: 2,
            isAvailableForSellIn: true,
            isAvailableForSellOut: true
          }
        ])
      };
    }
    return { ok: true, status: 200, text: async () => "[]" };
  };

  try {
    state.tab = "attributes";
    await renderCommercePage("product-attributes", content);
    const attrRegionHtml = byId.get("#prod-region").innerHTML;
    assert.match(attrRegionHtml, /Màu sắc/);
    assert.match(attrRegionHtml, /Đen \(DEN\)/);

    state.tab = "products";
    await renderCommercePage("products", content);
    const prodRegionHtml = byId.get("#prod-region").innerHTML;
    assert.match(prodRegionHtml, /AO-POLO/);
    assert.match(prodRegionHtml, /Sản phẩm gốc/);
    assert.match(prodRegionHtml, /Biến thể/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
