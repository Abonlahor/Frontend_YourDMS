// Visual regression (chỉ Chromium): shell, bảng, form trong popup, sticky action bar ở desktop/tablet/mobile.
// Dữ liệu động (ngày giờ, thân bảng, biểu đồ) được che để ảnh ổn định giữa các lần chạy.
// Tạo/cập nhật ảnh gốc: npx playwright test specs/visual.spec.mjs --update-snapshots
import { test, expect } from "@playwright/test";
import { PERSONAS } from "../fixtures/accounts.mjs";
import { login, openPage } from "../helpers/app.mjs";

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "mobile", width: 375, height: 812 }
];

const dynamicMasks = (page) => [
  page.locator("#today-label"),
  page.locator("#page-content tbody"),
  page.locator("#page-content canvas, #page-content svg"),
  page.locator("#page-content .stat-value, #page-content .kpi-value"),
  page.locator("#page-content .pagination, #page-content [data-record-count]")
];

test("màn đăng nhập", async ({ page }) => {
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto("/");
    await page.evaluate(() => localStorage.clear());
    await page.goto("/");
    await expect(page.locator("#login-form")).toBeVisible();
    await expect(page).toHaveScreenshot(`login-${vp.name}.png`, { fullPage: false });
  }
});

for (const vp of VIEWPORTS) {
  test(`shell, bảng và popup ở ${vp.name}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await login(page, PERSONAS.groupAdmin.username);
    await openPage(page, "outlets");
    await expect(page).toHaveScreenshot(`outlets-table-${vp.name}.png`, { mask: dynamicMasks(page) });
    // Sticky action bar khi chọn một dòng.
    const firstRow = page.locator("#page-content tbody tr[data-row-id]").first();
    if (await firstRow.count()) {
      await firstRow.locator("input[type=checkbox]").first().check().catch(async () => firstRow.click());
      await expect(page.locator("#page-content .table-panel").first()).toHaveScreenshot(`outlets-actionbar-${vp.name}.png`, { mask: dynamicMasks(page) });
    }
    await page.locator('#page-content [data-dt-action="import"]').first().click();
    await expect(page.locator("#modal-root .modal")).toHaveScreenshot(`import-modal-${vp.name}.png`);
  });
}
