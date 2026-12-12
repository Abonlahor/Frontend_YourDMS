// Workspace: đổi công ty liên tục không lẫn dữ liệu, mỗi request có đúng một header phạm vi, tải lại giữ ngữ cảnh,
// token hỏng quay về đăng nhập.
import { test, expect } from "@playwright/test";
import { COMPANY, COMPANY_GROUP, PERSONAS } from "../fixtures/accounts.mjs";
import { expectNoCriticalIssues, login, openPage, switchWorkspace, waitForNavigation, waitForPageSettled, watchPage } from "../helpers/app.mjs";

test("mỗi request API có đúng một header X-Company-Id hoặc X-Company-Group-Id", async ({ page }) => {
  const violations = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (!url.pathname.startsWith("/api/") || url.pathname.startsWith("/api/auth/login")) return;
    const headers = req.headers();
    const scopes = ["x-company-id", "x-company-group-id"].filter((h) => headers[h]);
    if (scopes.length !== 1) violations.push(`${req.method()} ${url.pathname} có ${scopes.length} header phạm vi`);
    if (headers["x-client-app"] !== "web") violations.push(`${req.method()} ${url.pathname} thiếu X-Client-App: web`);
  });
  await login(page, PERSONAS.groupAdmin.username);
  for (const pageId of ["outlets", "inventory", "approvals"]) await openPage(page, pageId);
  await switchWorkspace(page, `group:${COMPANY_GROUP}`);
  for (const pageId of ["outlets", "sales-report"]) await openPage(page, pageId);
  await switchWorkspace(page, COMPANY.beverage);
  await openPage(page, "products");
  expect(violations).toEqual([]);
});

test("đổi công ty liên tục khi trang đang tải: dữ liệu cuối cùng thuộc công ty được chọn sau cùng", async ({ page }) => {
  const issues = watchPage(page);
  await login(page, PERSONAS.groupAdmin.username);
  await openPage(page, "outlets");
  const switcher = page.locator("#company-switcher");
  // Đổi nhanh nhiều lần, không chờ lần trước tải xong.
  for (const value of [COMPANY.beverage, `group:${COMPANY_GROUP}`, COMPANY.main, COMPANY.beverage]) {
    await switcher.selectOption(value);
  }
  await waitForNavigation(page);
  await waitForPageSettled(page);
  await expect(switcher).toHaveValue(COMPANY.beverage);
  // Request danh sách sau khi ổn định phải gửi đúng công ty cuối cùng.
  const [request] = await Promise.all([
    page.waitForRequest((req) => new URL(req.url()).pathname === "/api/dms/outlets"),
    openPage(page, "outlets")
  ]);
  expect(request.headers()["x-company-id"]).toBe(COMPANY.beverage);
  const stored = await page.evaluate(() => ({ companyId: localStorage.getItem("yourdms_company_id"), groupId: localStorage.getItem("yourdms_group_id") }));
  expect(stored).toEqual({ companyId: COMPANY.beverage, groupId: null });
  expectNoCriticalIssues(issues, "đổi công ty liên tục");
});

test("tải lại trang giữ đúng công ty/tập đoàn đang chọn", async ({ page }) => {
  await login(page, PERSONAS.groupAdmin.username);
  await switchWorkspace(page, `group:${COMPANY_GROUP}`);
  await page.reload();
  await waitForNavigation(page);
  await expect(page.locator("#company-switcher")).toHaveValue(`group:${COMPANY_GROUP}`);
  await switchWorkspace(page, COMPANY.beverage);
  await page.reload();
  await waitForNavigation(page);
  await expect(page.locator("#company-switcher")).toHaveValue(COMPANY.beverage);
});

test("token hỏng hoặc hết hạn chuyển về màn đăng nhập, không render nghiệp vụ", async ({ page }) => {
  await login(page, PERSONAS.groupAdmin.username);
  await page.evaluate(() => localStorage.setItem("yourdms_access_token", "token-khong-hop-le"));
  await page.reload();
  await expect(page.locator("#login-form")).toBeVisible();
  await expect(page.locator("#navigation [data-page]")).toHaveCount(0);
});
