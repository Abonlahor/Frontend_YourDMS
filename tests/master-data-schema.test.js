import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installBrowserShim } from "./helpers/dom-shim.js";

// Chuẩn bị môi trường trình duyệt giả lập trước khi nạp mô-đun thật.
installBrowserShim();

const ui = await import("../public/js/ui-table.js");
const core = await import("../public/js/core.js");
const { state } = core;

const pharmaSchema = {
  entity: "outlet",
  industryProfile: { code: "PHARMA", name: "Dược phẩm" },
  capabilities: ["outlet.license"],
  standardFields: [
    { key: "code", label: "Mã điểm bán", visible: true, hideable: false },
    { key: "channel", label: "Kênh", visible: false, hideable: true },
    { key: "chainId", label: "Hệ thống chuỗi", visible: false, hideable: true },
    { key: "phone", label: "Số điện thoại", visible: true, hideable: false }
  ],
  customFields: [
    { key: "license_no", label: "Số giấy phép", dataType: "text", isRequired: true, displayOrder: 2, showInList: true, options: [] },
    { key: "pharmacy_type", label: "Loại cơ sở dược", dataType: "select", isRequired: false, displayOrder: 1, showInList: true, options: ["Nhà thuốc", "Phòng khám"] },
    { key: "beds", label: "Số giường", dataType: "number", isRequired: false, displayOrder: 3, showInList: false, options: [] },
    { key: "is_24h", label: "Mở 24 giờ", dataType: "boolean", isRequired: false, displayOrder: 4, showInList: false, options: [] },
    { key: "services", label: "Dịch vụ", dataType: "multiselect", isRequired: false, displayOrder: 5, showInList: false, options: ["Tư vấn", "Giao hàng"] }
  ]
};

function createFormStub(values = {}, checked = {}) {
  const fieldErrors = new Map();
  const form = {
    elements: Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value }])),
    querySelectorAll(selector) {
      const nameMatch = selector.match(/name="([^"]+)"/);
      if (nameMatch) return (checked[nameMatch[1]] || []).map((value) => ({ value, checked: true }));
      if (selector === "[data-field-error]") return [...fieldErrors.values()];
      return [];
    },
    querySelector(selector) {
      const errorMatch = selector.match(/data-field-error="([^"]+)"/);
      if (!errorMatch) return null;
      if (!fieldErrors.has(errorMatch[1])) {
        fieldErrors.set(errorMatch[1], { textContent: "", hidden: true, closest: () => ({ classList: { add() {} } }) });
      }
      return fieldErrors.get(errorMatch[1]);
    }
  };
  return { form, fieldErrors };
}

test("Trường chuẩn ẩn theo ngành; không có schema thì giữ hành vi cũ (hiện tất cả)", () => {
  assert.equal(ui.isStandardFieldVisible(pharmaSchema, "channel"), false);
  assert.equal(ui.isStandardFieldVisible(pharmaSchema, "chainId"), false);
  assert.equal(ui.isStandardFieldVisible(pharmaSchema, "phone"), true);
  assert.equal(ui.isStandardFieldVisible(pharmaSchema, "khong_khai_bao"), true);
  assert.equal(ui.isStandardFieldVisible(null, "channel"), true, "Công ty FMCG cũ hoặc chưa có schema không bị đổi hành vi bảng");
  assert.equal(ui.hasSchemaCapability(pharmaSchema, "outlet.license"), true);
  assert.equal(ui.hasSchemaCapability(pharmaSchema, "product.requireLotExpiry"), false);
});

test("Ô nhập trường tùy chỉnh theo thứ tự, đánh dấu bắt buộc, escape dữ liệu và có chỗ báo lỗi tại field", () => {
  const html = ui.customFieldInputsHtml(pharmaSchema, { license_no: "<b>GP-1</b>", pharmacy_type: "Nhà thuốc", services: ["Tư vấn"], is_24h: true });

  assert.ok(html.indexOf("cf__pharmacy_type") < html.indexOf("cf__license_no"), "Sắp xếp theo displayOrder");
  assert.match(html, /Số giấy phép \*/);
  assert.match(html, /value="&lt;b&gt;GP-1&lt;\/b&gt;"/);
  assert.equal(html.includes("<b>GP-1</b>"), false, "Không chèn HTML thô từ dữ liệu");
  assert.match(html, /<option value="Nhà thuốc" selected>/);
  assert.match(html, /type="checkbox" name="cf__services" value="Tư vấn" checked/);
  assert.match(html, /<option value="true" selected>/);
  assert.match(html, /data-field-error="customFields\.license_no"/);
  assert.equal(ui.customFieldInputsHtml(null, {}), "");
});

test("Đọc giá trị trường tùy chỉnh: chuyển kiểu, báo lỗi số sai và trường bắt buộc, ô trống gửi null để xóa", () => {
  const { form } = createFormStub({ cf__license_no: "  ", cf__pharmacy_type: "Phòng khám", cf__beds: "abc", cf__is_24h: "false" }, { cf__services: ["Giao hàng"] });

  const result = ui.readCustomFieldValues(form, pharmaSchema);

  assert.equal(result.values.license_no, null);
  assert.equal(result.values.pharmacy_type, "Phòng khám");
  assert.equal(result.values.is_24h, false);
  assert.deepEqual(result.values.services, ["Giao hàng"]);
  assert.ok(result.errors["customFields.license_no"], "Thiếu trường bắt buộc phải báo lỗi tại field");
  assert.ok(result.errors["customFields.beds"], "Số không hợp lệ phải báo lỗi tại field");

  const ok = ui.readCustomFieldValues(createFormStub({ cf__license_no: "GP-9", cf__beds: "12" }).form, pharmaSchema);
  assert.deepEqual(ok.errors, {});
  assert.equal(ok.values.beds, 12);
  assert.equal(ok.values.services, null);
});

test("Lỗi ValidationProblem của BE hiển thị tại đúng field và giữ dữ liệu trên form", () => {
  const { form, fieldErrors } = createFormStub({ cf__license_no: "GP-1" });
  const apiError = { data: { errors: { "customFields.license_no": ["Vui lòng nhập Số giấy phép."], "khong_co_field": ["x"] } } };

  const shown = ui.applyApiFieldErrors(form, apiError);

  assert.equal(shown, 2, "Stub tạo chỗ báo lỗi cho mọi key; view thật chỉ gắn được key có trên form");
  assert.equal(fieldErrors.get("customFields.license_no").textContent, "Vui lòng nhập Số giấy phép.");
  assert.equal(fieldErrors.get("customFields.license_no").hidden, false);
  assert.equal(form.elements.cf__license_no.value, "GP-1");
  ui.clearFieldErrors(form);
  assert.equal(fieldErrors.get("customFields.license_no").hidden, true);
  assert.equal(ui.applyApiFieldErrors(form, new Error("Mất kết nối")), 0);
});

test("Cột bảng chỉ gồm trường showInList và định dạng giá trị theo kiểu", () => {
  const columns = ui.customFieldColumns(pharmaSchema);

  assert.deepEqual(columns.map((c) => c[0]), ["customFields.pharmacy_type", "customFields.license_no"]);
  assert.equal(columns[1][2]({ customFields: { license_no: "<i>x</i>" } }), "&lt;i&gt;x&lt;/i&gt;");
  assert.equal(columns[0][2]({}), "—");
  assert.equal(ui.formatCustomFieldValue({ dataType: "date" }, "2027-06-30"), "30/06/2027");
  assert.equal(ui.formatCustomFieldValue({ dataType: "multiselect" }, ["A", "B"]), "A, B");
  assert.match(ui.customFieldDetailHtml(pharmaSchema, { license_no: "GP-1" }), /GP-1/);
  assert.equal(ui.customFieldDetailHtml({ customFields: [] }, {}), "");
});

test("Tải schema fail-closed khi context chưa sẵn sàng, cache theo phiên context và tải lại khi đổi công ty", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return { ok: true, status: 200, text: async () => JSON.stringify(pharmaSchema) };
  };
  const previousStatus = state.contextStatus;
  const previousVersion = state.contextVersion;
  try {
    state.contextStatus = "loading";
    await assert.rejects(() => core.loadMasterDataSchema("outlet"), "Context chưa sẵn sàng thì không trả schema");
    assert.equal(calls.length, 0);

    state.contextStatus = "ready";
    await assert.rejects(() => core.loadMasterDataSchema("order"));

    const first = await core.loadMasterDataSchema("outlet");
    const second = await core.loadMasterDataSchema("outlet");
    assert.equal(first, second);
    assert.equal(calls.length, 1, "Cùng phiên context dùng cache");
    assert.match(calls[0], /\/api\/dms\/master-data\/schema\?entity=outlet$/);

    state.contextVersion += 1;
    await core.loadMasterDataSchema("outlet");
    assert.equal(calls.length, 2, "Đổi công ty (tăng contextVersion) thì tải lại schema");

    core.invalidateMasterDataSchema();
    await core.loadMasterDataSchema("outlet");
    assert.equal(calls.length, 3, "Sau khi quản trị trường thì tải lại schema");

    globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ unexpected: true }) });
    state.contextVersion += 1;
    await assert.rejects(() => core.loadMasterDataSchema("product"), "Phản hồi sai cấu trúc phải ném lỗi để không render form");
  } finally {
    globalThis.fetch = originalFetch;
    state.contextStatus = previousStatus;
    state.contextVersion = previousVersion;
    core.invalidateMasterDataSchema();
  }
});

test("Form sản phẩm và điểm bán tải schema trước khi mở, không còn danh sách ngành hard-code ở FE", () => {
  const read = (file) => readFileSync(new URL(`../public/js/${file}`, import.meta.url), "utf8");
  const commerce = read("views-commerce.js");
  const distribution = read("views-distribution.js");
  const pagesConfig = read("pages-config.js");

  assert.equal(/PRODUCT_INDUSTRY_OPTIONS\s*=/.test(pagesConfig), false, "Danh sách ngành lấy từ GET /api/dms/industry-profiles");
  assert.equal(commerce.includes("PRODUCT_INDUSTRY_OPTIONS"), false);

  for (const [source, fnName, entity] of [[commerce, "openProductForm", "product"], [distribution, "openOutletForm", "outlet"]]) {
    const start = source.indexOf(`async function ${fnName}(`);
    assert.ok(start >= 0, `${fnName} phải là hàm async`);
    const body = source.slice(start, start + 5000);
    const schemaIndex = body.indexOf(`loadMasterDataSchema("${entity}")`);
    const modalIndex = body.indexOf("showModal(");
    assert.ok(schemaIndex > 0 && schemaIndex < modalIndex, `${fnName} phải tải schema trước khi mở form`);
    assert.match(body.slice(schemaIndex, modalIndex), /if \(!isViewActive\(content\)\) return;/);
    assert.match(body, /customFieldInputsHtml\(schema/);
  }
  assert.match(distribution, /showField\("channel"\)/, "Kênh GT/MT ẩn theo ngành");
  assert.match(distribution, /showField\("chainId"\)/, "Chuỗi ẩn theo ngành");
});

test("Danh mục ngành lấy từ BE, có cache và tải lại sau khi quản trị nền tảng sửa ngành", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  let profiles = [{ code: "FMCG", name: "FMCG / F&B" }];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return { ok: true, status: 200, text: async () => JSON.stringify(profiles) };
  };
  try {
    core.invalidateIndustryProfiles();
    assert.deepEqual((await core.loadIndustryProfiles()).map((x) => x.code), ["FMCG"]);
    await core.loadIndustryProfiles();
    assert.equal(calls.length, 1, "Dùng cache khi chưa có thay đổi");
    profiles = [...profiles, { code: "MEDICAL_DEVICES", name: "Thiết bị y tế" }];
    core.invalidateIndustryProfiles();
    assert.deepEqual((await core.loadIndustryProfiles()).map((x) => x.code), ["FMCG", "MEDICAL_DEVICES"]);
    assert.equal(calls.length, 2);
    profiles = [];
    core.invalidateIndustryProfiles();
    await assert.rejects(() => core.loadIndustryProfiles(), "Danh sách rỗng là lỗi, không render ô chọn ngành rỗng");
  } finally {
    globalThis.fetch = originalFetch;
    core.invalidateIndustryProfiles();
  }
});

test("Tab Danh mục ngành chỉ dành cho quản trị nền tảng, form chạy trong trang và báo lỗi tại field", () => {
  const source = readFileSync(new URL("../public/js/views-crm-admin.js", import.meta.url), "utf8");
  assert.match(source, /\.\.\.\(isPlat \? \[\{ label: "Danh mục ngành", value: "industries" \}\] : \[\]\)/);
  assert.match(source, /\.\.\.\(isPlat \? \["industries"\] : \[\]\)/, "Người không phải quản trị nền tảng bị đưa về tab công ty");
  const start = source.indexOf("async function renderIndustryProfilesAdmin(");
  assert.ok(start >= 0);
  const body = source.slice(start, source.indexOf("// 8. COMPANY GROUPS", start));
  assert.match(body, /if \(!state\.user\?\.isPlatformAdmin\)/);
  assert.equal(body.includes("showModal("), false, "Form ngành có danh sách trường mẫu dài nên không dùng modal");
  assert.match(body, /applyApiFieldErrors\(form, e\)/);
  assert.match(body, /invalidateIndustryProfiles\(\)/);
  assert.match(body, /trashFilterOptions\("industry-profiles"/);
  assert.match(body, /defaultFields\[\$\{index\}\]\.\$\{slot\.dataset\.slot\}/, "Lỗi BE theo vị trí trường mẫu gắn đúng ô");
});
