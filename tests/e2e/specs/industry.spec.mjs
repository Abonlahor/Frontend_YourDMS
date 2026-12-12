// Đa ngành: 3 công ty dùng 3 hồ sơ ngành (FMCG, Dược phẩm, Vật liệu xây dựng); cột Kênh ẩn theo ngành,
// trường tùy chỉnh mặc định của ngành (sản phẩm) xuất hiện trong Cấu hình công ty.
import { test, expect } from "@playwright/test";
import { COMPANY, PERSONAS } from "../fixtures/accounts.mjs";
import { setCompanyIndustry } from "../helpers/api-setup.mjs";
import { expectNoCriticalIssues, login, openPage, openTab, switchWorkspace, watchPage } from "../helpers/app.mjs";

const CASES = [
  { name: "FMCG ở công ty chính", companyId: COMPANY.main, industry: "FMCG", channelVisible: true, fieldLabel: null },
  { name: "Dược phẩm ở công ty Đồ uống", companyId: COMPANY.beverage, industry: "PHARMA", channelVisible: false, fieldLabel: "Số đăng ký lưu hành" },
  { name: "Vật liệu xây dựng ở công ty SaaS", companyId: COMPANY.saas, industry: "CONSTRUCTION", channelVisible: false, fieldLabel: "Quy cách / kích thước", persona: PERSONAS.saasAdmin }
];

test.beforeAll(async ({ request }) => {
  for (const c of CASES) await setCompanyIndustry(request, c.companyId, c.industry, (c.persona || PERSONAS.groupAdmin).username);
});

test.afterAll(async ({ request }) => {
  // Trả các công ty về FMCG để các test khác (smoke, visual) không phụ thuộc thứ tự chạy.
  for (const c of CASES) await setCompanyIndustry(request, c.companyId, "FMCG", (c.persona || PERSONAS.groupAdmin).username);
});

for (const c of CASES) {
  test(`màn Điểm bán theo ngành: ${c.name}`, async ({ page }) => {
    const issues = watchPage(page);
    await login(page, (c.persona || PERSONAS.groupAdmin).username);
    if (!c.persona) await switchWorkspace(page, c.companyId);
    await openPage(page, "outlets");
    // Chờ bảng điểm bán render xong (dữ liệu tải sau khung trang).
    await expect(page.locator("#page-content table thead th").first()).toBeVisible();
    const headers = (await page.locator("#page-content table thead th").allInnerTexts()).map((x) => x.trim());
    if (c.channelVisible) expect(headers.some((h) => /^Kênh/.test(h)), `cột Kênh phải hiện: ${headers}`).toBe(true);
    else expect(headers.some((h) => /^Kênh/.test(h)), `cột Kênh phải ẩn: ${headers}`).toBe(false);
    if (c.fieldLabel) {
      await openPage(page, "company-settings");
      await openTab(page, "custom-fields");
      await expect(page.locator("#page-content")).toContainText(c.fieldLabel);
    }
    expectNoCriticalIssues(issues, c.name);
  });
}
