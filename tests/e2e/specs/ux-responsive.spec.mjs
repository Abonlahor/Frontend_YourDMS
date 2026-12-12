// UX: thao tác bàn phím, desktop/tablet/mobile không tràn ngang, menu mobile mở/đóng được.
import { test, expect } from "@playwright/test";
import { PERSONAS, DEMO_PASSWORD } from "../fixtures/accounts.mjs";
import { expectNoCriticalIssues, login, openPage, waitForNavigation, watchPage } from "../helpers/app.mjs";

test("đăng nhập chỉ bằng bàn phím, Ctrl+K mở tìm nhanh, Escape đóng popup", async ({ page }) => {
  const issues = watchPage(page);
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/");
  await page.locator("#login-form input[name=userName]").focus();
  await page.keyboard.type(PERSONAS.groupAdmin.username);
  await page.keyboard.press("Tab");
  await expect(page.locator("#login-form input[name=password]")).toBeFocused();
  await page.keyboard.type(DEMO_PASSWORD);
  await page.keyboard.press("Enter");
  await waitForNavigation(page);

  await page.keyboard.press("Control+k");
  await expect(page.locator("#topbar-cmd-search")).toBeFocused();
  await page.keyboard.press("Escape");

  await openPage(page, "outlets");
  await page.locator('#page-content [data-dt-action="import"]').first().click();
  await expect(page.locator("#modal-root .modal")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#modal-root .modal")).toHaveCount(0);
  expectNoCriticalIssues(issues, "bàn phím");
});

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "mobile", width: 375, height: 812 }
];

for (const vp of VIEWPORTS) {
  test(`bố cục ${vp.name} ${vp.width}px: không tràn ngang ở các màn chính`, async ({ page }) => {
    const issues = watchPage(page);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await login(page, PERSONAS.groupAdmin.username);
    for (const pageId of ["overview", "outlets", "sellout", "inventory", "approvals", "company-settings"]) {
      await openPage(page, pageId);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${pageId} tràn ngang ${overflow}px`).toBeLessThanOrEqual(1);
    }
    if (vp.width <= 620) {
      const toggle = page.locator("#menu-toggle");
      await expect(toggle).toBeVisible();
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Escape");
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
    }
    expectNoCriticalIssues(issues, vp.name);
  });
}
