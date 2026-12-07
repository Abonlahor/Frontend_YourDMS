import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };

test("Hàm lọc module ẩn menu và quyền phân hệ không thuộc danh sách enabledModules của công ty", async () => {
  const {
    navigationGroups,
    isNavItemVisible,
    getVisiblePermissionResources
  } = await import("../public/js/pages-config.js");

  const gtCoreModules = [
    "core.platform",
    "channel.gt",
    "network.territories",
    "network.routes",
    "master.catalog",
    "field.workforce",
    "field.visits",
    "reporting.analytics"
  ];

  const allNavItems = navigationGroups.flatMap((g) => g.items);
  const byId = new Map(allNavItems.map((i) => [i.id, i]));

  assert.equal(isNavItemVisible(byId.get("distributors"), gtCoreModules), true);
  assert.equal(isNavItemVisible(byId.get("sellout"), gtCoreModules), true);
  assert.equal(isNavItemVisible(byId.get("chains"), gtCoreModules), false);
  assert.equal(isNavItemVisible(byId.get("leads"), gtCoreModules), false);
  assert.equal(isNavItemVisible(byId.get("promotions"), gtCoreModules), false);
  assert.equal(isNavItemVisible(byId.get("automation"), gtCoreModules), false);

  const mtPoModules = ["core.platform", "channel.mt", "master.catalog", "channel.mt_orders"];
  assert.equal(isNavItemVisible(byId.get("chains"), mtPoModules), true);
  assert.equal(isNavItemVisible(byId.get("sellout"), mtPoModules), true);
  assert.equal(isNavItemVisible(byId.get("distributors"), mtPoModules), false);

  const visiblePerms = getVisiblePermissionResources(gtCoreModules).map((r) => r.key);
  assert.ok(visiblePerms.includes("distributors"));
  assert.ok(!visiblePerms.includes("chains"));
  assert.ok(!visiblePerms.includes("leads"));
  assert.ok(!visiblePerms.includes("promotions"));
});

test("Hàm hiển thị kết quả import CSV báo lỗi chi tiết từng dòng, cột, giá trị và hướng dẫn sửa theo template", async () => {
  const { renderImportValidationResultHtml } = await import("../public/js/data-transfer.js");

  const errorHtml = renderImportValidationResultHtml({
    hasErrors: true,
    sampleRow: "OUT-SAMPLE-01,Tạp hóa Mẫu,GT,Grocery,0909111222,\"123 Nguyễn Văn Trỗi\",Active",
    errors: [
      {
        row: 4,
        dataRow: 1,
        column: "Channel",
        value: "INVALID",
        message: "Kênh 'INVALID' không hợp lệ.",
        suggestion: "Điền GT hoặc MT theo Template mẫu."
      }
    ]
  }, "outlets");

  assert.match(errorHtml, /Dòng 4/);
  assert.match(errorHtml, /Channel/);
  assert.match(errorHtml, /INVALID/);
  assert.match(errorHtml, /Điền GT hoặc MT theo Template mẫu/);
  assert.match(errorHtml, /OUT-SAMPLE-01/);
  assert.match(errorHtml, /chưa ghi bản ghi nào/);

  const okHtml = renderImportValidationResultHtml({
    importedCount: 3,
    updatedCount: 1,
    skippedCount: 0,
    errors: []
  }, "outlets");
  assert.match(okHtml, /Thêm mới <strong>3<\/strong>/);
  assert.match(okHtml, /Cập nhật <strong>1<\/strong>/);
});

test("Màn hình quản trị công ty và cấu hình công ty tích hợp cấu hình gói module", () => {
  const adminSrc = fs.readFileSync(path.join(process.cwd(), "public", "js", "views-crm-admin.js"), "utf8");
  assert.match(adminSrc, /\/api\/dms\/company-modules/);
  assert.match(adminSrc, /\/api\/platform\/companies\/.*\/modules/);
  assert.match(adminSrc, /\/api\/platform\/modules\/catalog/);
  assert.match(adminSrc, /name="modulePreset"/);
  assert.match(adminSrc, /buildCompanyModuleSelectorHtml/);
  assert.match(adminSrc, /bindCompanyModuleSelector/);
  assert.match(adminSrc, /openCompanyModulesModal/);
  assert.match(adminSrc, /data-mod-select-all/);
  assert.match(adminSrc, /data-mod-clear-all/);
  assert.match(adminSrc, /enabledModules:\s*selectedModules/);
});
