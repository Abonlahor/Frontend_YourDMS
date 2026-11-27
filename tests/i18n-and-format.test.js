import test from "node:test";
import assert from "node:assert/strict";
import { installBrowserShim } from "./helpers/dom-shim.js";

installBrowserShim();

const { getLang, setLang, t } = await import("../public/js/i18n.js");
const { formatMoney, formatValue, state } = await import("../public/js/core.js");

test("i18n translates province/ward and navigation labels cleanly across vi and en", () => {
  setLang("vi");
  assert.equal(getLang(), "vi");
  assert.equal(t("Chọn tỉnh/thành trước"), "Chọn tỉnh/thành trước");

  setLang("en");
  assert.equal(getLang(), "en");
  assert.equal(t("Tỉnh/thành (mới)"), "Province/city (new)");
  assert.equal(t("Phường/xã (mới)"), "Ward/commune (new)");
  assert.equal(t("Chọn tỉnh/thành trước"), "Select province/city first");
  assert.equal(t("Nhà phân phối"), "Distributors");

  setLang("vi");
});

test("multi-currency formatMoney respects company currency decimalPlaces", () => {
  state.currencies = [
    { code: "VND", name: "Vietnam Dong", symbol: "₫", decimalPlaces: 0, isDefault: true, isActive: true },
    { code: "USD", name: "US Dollar", symbol: "$", decimalPlaces: 2, isDefault: false, isActive: true }
  ];

  setLang("en");
  const usd = formatMoney(125.5, "USD");
  const vnd = formatMoney(150000, "VND");
  assert.match(usd, /125\.50/);
  assert.match(vnd, /150,000/);
  assert.equal(formatValue(null, "price"), "—");
  setLang("vi");
});
