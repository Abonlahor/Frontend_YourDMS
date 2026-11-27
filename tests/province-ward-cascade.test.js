import test from "node:test";
import assert from "node:assert/strict";
import { installBrowserShim, createSelectMock } from "./helpers/dom-shim.js";

installBrowserShim();

const { bindProvinceWardSelect } = await import("../public/js/views-distribution.js");

test("bindProvinceWardSelect disables ward dropdown until a province is chosen", async () => {
  const provEl = createSelectMock("");
  const wardEl = createSelectMock("");
  const calls = [];
  const mockApi = async (url) => {
    calls.push(url);
    return [];
  };

  await bindProvinceWardSelect(provEl, wardEl, "", "", mockApi);

  assert.equal(calls.length, 0);
  assert.equal(wardEl.disabled, true);
  assert.equal(wardEl.value, "");
  assert.match(wardEl.innerHTML, /Chọn tỉnh\/thành trước/);
});

test("bindProvinceWardSelect loads and enables child wards when selecting a province", async () => {
  const provEl = createSelectMock("");
  const wardEl = createSelectMock("");
  const wardsByProvince = {
    "49": [
      { code: "49001", name: "Phường Sài Gòn", provinceCode: "49" },
      { code: "49002", name: "Phường Bến Thành", provinceCode: "49" }
    ],
    "62": [
      { code: "62001", name: "Phường Long Xuyên", provinceCode: "62" },
      { code: "62002", name: "Phường Rạch Giá", provinceCode: "62" }
    ]
  };
  const calls = [];
  const mockApi = async (url) => {
    calls.push(url);
    const code = new URL(url, "http://localhost").searchParams.get("provinceCode");
    return wardsByProvince[code] || [];
  };

  await bindProvinceWardSelect(provEl, wardEl, "", "", mockApi);
  await provEl.triggerChange("62");

  assert.deepEqual(calls, ["/api/dms/master/wards?provinceCode=62"]);
  assert.equal(wardEl.disabled, false);
  assert.equal(wardEl.options.length, 3); // placeholder + 2 wards
  assert.equal(wardEl.options[1].value, "62001");
  assert.equal(wardEl.options[1].text, "Phường Long Xuyên");

  await provEl.triggerChange("49");
  assert.equal(wardEl.disabled, false);
  assert.equal(wardEl.options[1].value, "49001");
  assert.equal(wardEl.value, "");
});

test("bindProvinceWardSelect keeps ward disabled and cleared when province has no wards or is cleared", async () => {
  const provEl = createSelectMock("49");
  const wardEl = createSelectMock("49001");
  const mockApi = async (url) => {
    const code = new URL(url, "http://localhost").searchParams.get("provinceCode");
    return code === "49" ? [{ code: "49001", name: "Phường Sài Gòn", provinceCode: "49" }] : [];
  };

  await bindProvinceWardSelect(provEl, wardEl, "49", "49001", mockApi);
  assert.equal(wardEl.disabled, false);
  assert.equal(wardEl.value, "49001");

  await provEl.triggerChange("99");
  assert.equal(wardEl.disabled, true);
  assert.equal(wardEl.value, "");
  assert.match(wardEl.innerHTML, /Chưa có dữ liệu phường\/xã cho tỉnh này/);

  await provEl.triggerChange("");
  assert.equal(wardEl.disabled, true);
  assert.equal(wardEl.value, "");
  assert.match(wardEl.innerHTML, /Chọn tỉnh\/thành trước/);
});

test("bindProvinceWardSelect ignores stale out-of-order responses when switching provinces quickly", async () => {
  const provEl = createSelectMock("");
  const wardEl = createSelectMock("");

  let resolveSlow;
  let resolveFast;
  const mockApi = (url) => {
    const code = new URL(url, "http://localhost").searchParams.get("provinceCode");
    if (code === "01") {
      return new Promise((r) => { resolveSlow = r; });
    }
    return new Promise((r) => { resolveFast = r; });
  };

  await bindProvinceWardSelect(provEl, wardEl, "", "", mockApi);

  const pSlow = provEl.triggerChange("01");
  const pFast = provEl.triggerChange("49");

  resolveFast([{ code: "49001", name: "Phường Sài Gòn", provinceCode: "49" }]);
  await pFast;
  assert.equal(wardEl.options.some((o) => o.value === "49001"), true);

  resolveSlow([{ code: "01001", name: "Phường Hoàn Kiếm", provinceCode: "01" }]);
  await pSlow;

  // Stale response from "01" must NOT overwrite newer province "49" wards.
  assert.equal(wardEl.options.some((o) => o.value === "49001"), true);
  assert.equal(wardEl.options.some((o) => o.value === "01001"), false);
});
