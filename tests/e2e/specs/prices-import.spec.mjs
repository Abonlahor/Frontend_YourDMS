// Nhập CSV bảng giá: lỗi hiển thị theo dòng/cột, không ghi bản ghi nào; tài khoản chỉ có prices:update vẫn nhập được.
import { test, expect } from "@playwright/test";
import { COMPANY, PERSONAS } from "../fixtures/accounts.mjs";
import { createLimitedUser, permission } from "../helpers/api-setup.mjs";
import { API_BASE, apiLogin, expectNoCriticalIssues, login, openPage, scopeHeaders, watchPage } from "../helpers/app.mjs";

const HEADER = "Sku,OrderType,RegionCode,AreaCode,UnitPrice,Currency,EffectiveFrom,EffectiveTo";

async function importCsv(page, csv) {
  await page.locator('#page-content [data-dt-action="import"][data-dt-entity="prices"]').click();
  const modal = page.locator("#modal-root .modal");
  await expect(modal).toBeVisible();
  await modal.locator("#import-csv-text").fill(csv);
  const responsePromise = page.waitForResponse((r) => r.url().includes("/api/dms/data-transfer/prices/import"));
  await page.locator('#modal-root button[type="submit"]').first().click();
  return responsePromise;
}

test("CSV bảng giá sai báo lỗi theo dòng và cột, không ghi dữ liệu", async ({ page, request }) => {
  const issues = watchPage(page);
  const token = await apiLogin(request, PERSONAS.groupAdmin.username);
  const headers = scopeHeaders(token, { companyId: COMPANY.main });
  const before = await (await request.get(`${API_BASE}/api/dms/prices`, { headers })).json();

  await login(page, PERSONAS.groupAdmin.username);
  await openPage(page, "prices");
  const csv = [HEADER, "SKU-KHONG-TON-TAI,SellOut,,,1000,VND,2026-12-01,", "KC-3IN1-20,SellOut,,,-5,VND,2026-12-01,", "KC-3IN1-20,SaiLoai,,,1000,VND,ngay-sai,"].join("\n");
  const response = await importCsv(page, csv);
  expect(response.status()).toBeGreaterThanOrEqual(400);
  const result = page.locator("#import-csv-result");
  await expect(result).toContainText("chưa ghi bản ghi nào");
  const rows = result.locator("tbody tr");
  expect(await rows.count()).toBeGreaterThanOrEqual(3);
  const text = await result.innerText();
  for (const column of ["Sku", "UnitPrice", "OrderType"]) expect(text, `có lỗi ở cột ${column}`).toContain(column);
  // Form giữ nguyên nội dung đã dán để người dùng sửa tiếp.
  await expect(page.locator("#import-csv-text")).toHaveValue(csv);

  const after = await (await request.get(`${API_BASE}/api/dms/prices`, { headers })).json();
  expect(after.length, "không ghi thêm giá nào").toBe(before.length);
  expectNoCriticalIssues(issues, "nhập CSV bảng giá lỗi");
});

test("tài khoản chỉ có prices:update thấy nút thiết lập giá và nhập CSV hợp lệ thành công", async ({ page, request }) => {
  const account = await createLimitedUser(request, "priceupd", [permission("prices", { canUpdate: true }), permission("products")]);
  const issues = watchPage(page);
  await login(page, account.username, account.password);
  await openPage(page, "prices");
  await expect(page.locator("#btn-set-price")).toBeVisible();
  const csv = [HEADER, "KC-3IN1-20,SellOut,,,64000,VND,2027-01-01,"].join("\n");
  const response = await importCsv(page, csv);
  expect(response.status(), await response.text()).toBe(200);
  await expect(page.locator("#import-csv-result")).toContainText("Kết quả");
  expectNoCriticalIssues(issues, "prices:update nhập CSV");
});
