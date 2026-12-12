// RBAC: tài khoản chỉ có quyền thấy/xem không thấy nút ghi trên web và BE trả 403 khi gọi thẳng API ghi/xuất/duyệt.
import { test, expect } from "@playwright/test";
import { COMPANY } from "../fixtures/accounts.mjs";
import { createLimitedUser, permission } from "../helpers/api-setup.mjs";
import { API_BASE, apiLogin, expectNoCriticalIssues, listNavigationPages, login, openPage, scopeHeaders, watchPage } from "../helpers/app.mjs";

const VIEW_ONLY_RESOURCES = ["outlets", "products", "prices", "approvals", "inventory", "leads", "contacts", "reports", "visits", "attendance", "distributors"];

test.describe("tài khoản chỉ xem", () => {
  let account;
  test.beforeAll(async ({ request }) => {
    account = await createLimitedUser(request, "viewonly", VIEW_ONLY_RESOURCES.map((r) => permission(r)));
  });

  test("web không hiện nút tạo/sửa/xóa/duyệt/xuất ở các màn được xem", async ({ page }) => {
    const issues = watchPage(page);
    await login(page, account.username, account.password);
    const pages = await listNavigationPages(page);
    // Không được thấy trang quản trị khi không có quyền.
    for (const adminPage of ["users", "roles", "companies", "company-settings", "dynamic-menu"]) {
      expect(pages, `không thấy trang ${adminPage}`).not.toContain(adminPage);
    }
    for (const pageId of ["outlets", "products", "prices", "approvals", "inventory", "leads", "contacts"]) {
      if (!pages.includes(pageId)) continue;
      await openPage(page, pageId);
      const writeButtons = await page.$$eval("#page-content button", (buttons) => buttons
        .filter((b) => b.offsetParent !== null && !b.disabled)
        .map((b) => b.innerText.trim().replace(/\s+/g, " "))
        .filter((text) => /^(＋|\+)|^(Thêm|Tạo|Nhập tệp|Duyệt|Từ chối|Khai báo|Xuất CSV)/.test(text)));
      expect(writeButtons, `nút ghi hiển thị ở ${pageId}`).toEqual([]);
    }
    expectNoCriticalIssues(issues, "tài khoản chỉ xem");
  });

  test("BE trả 403 khi gọi thẳng API ghi, xuất và duyệt", async ({ request }) => {
    const token = await apiLogin(request, account.username, account.password);
    const headers = scopeHeaders(token, { companyId: COMPANY.main });
    const calls = [
      ["POST", "/api/dms/outlets", { code: "E2E-403", name: "Không được tạo" }],
      ["POST", "/api/crm/leads", { title: "Không được tạo" }],
      ["POST", "/api/crm/contacts", { name: "Không được tạo" }],
      ["PUT", "/api/dms/inventory/lots", { productId: "00000000-0000-0000-0000-000000000000", lotNumber: "X", quantity: 1 }],
      ["GET", "/api/dms/data-transfer/outlets/export", null],
      ["GET", "/api/dms/data-transfer/products/export", null],
      ["GET", "/api/dms/data-transfer/attendance-overview/export", null]
    ];
    for (const [method, path, data] of calls) {
      const res = await request.fetch(`${API_BASE}${path}`, { method, headers, data: data ?? undefined });
      expect(res.status(), `${method} ${path}`).toBe(403);
    }
    // Quyết định phê duyệt cần approvals:approve: lấy một phiếu bất kỳ (nếu có) rồi gửi quyết định.
    const list = await request.get(`${API_BASE}/api/approvals/requests`, { headers });
    expect(list.status()).toBe(200);
    const items = await list.json();
    const requestId = (Array.isArray(items) ? items : items.items || [])[0]?.id || "00000000-0000-0000-0000-000000000001";
    const decision = await request.post(`${API_BASE}/api/approvals/requests/${requestId}/decision`, { headers, data: { decision: "Approved", comment: "E2E" } });
    expect([403, 404], "quyết định phê duyệt khi thiếu approvals:approve").toContain(decision.status());
  });
});

test("nhân viên bán hàng không có quyền web bị chặn đăng nhập web với thông báo rõ ràng", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/");
  await page.locator("#login-form input[name=userName]").fill("gt_sr_quan1");
  await page.locator("#login-form input[name=password]").fill("DummyTest@1234");
  await page.locator("#login-form button[type=submit]").click();
  await expect(page.locator("#login-error")).not.toBeEmpty();
  await expect(page.locator("#app-shell")).toBeHidden();
});
