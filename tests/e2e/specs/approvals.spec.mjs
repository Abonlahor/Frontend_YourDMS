// Phê duyệt nhiều cấp: quyết định trên web gửi expectedStep; phiếu vừa được người khác duyệt (409) báo lỗi rõ ràng,
// không duyệt thêm một cấp và danh sách tự tải lại.
import { test, expect } from "@playwright/test";
import { COMPANY, PERSONAS } from "../fixtures/accounts.mjs";
import { API_BASE, apiLogin, expectNoCriticalIssues, login, openPage, scopeHeaders, watchPage } from "../helpers/app.mjs";

test("duyệt cấp 1 trên web khi cấp 1 vừa được duyệt ở nơi khác: hiện lỗi 409 và phiếu giữ ở cấp 2", async ({ page, request }) => {
  const token = await apiLogin(request, PERSONAS.groupAdmin.username);
  const headers = scopeHeaders(token, { companyId: COMPANY.main });
  const documentType = `E2E${Date.now().toString(36)}`;
  const wf = await request.post(`${API_BASE}/api/approvals/workflows`, {
    headers,
    data: { name: `E2E duyệt 2 cấp ${documentType}`, documentType, channel: "All", steps: [
      { stepOrder: 1, approverRoleId: null, approverUserId: null, escalateToParentOnAbsence: true },
      { stepOrder: 2, approverRoleId: null, approverUserId: null, escalateToParentOnAbsence: true }
    ] }
  });
  expect(wf.status(), await wf.text()).toBe(201);
  const title = `Phiếu E2E ${documentType}`;
  const created = await request.post(`${API_BASE}/api/approvals/requests`, { headers, data: { title, category: documentType, documentType, amount: 1000000 } });
  expect(created.status(), await created.text()).toBe(201);
  const requestId = (await created.json()).id;

  const issues = watchPage(page);
  await login(page, PERSONAS.groupAdmin.username);
  await openPage(page, "approvals");
  const row = page.locator(`#page-content tr[data-row-id="${requestId}"]`);
  await expect(row).toBeVisible();
  await row.click();
  await page.locator(`#page-content [data-row-action="decision"]`).first().click();
  await expect(page.locator("#modal-root #dec-form")).toBeVisible();

  // Trong lúc popup đang mở, cấp 1 được duyệt ở nơi khác.
  const elsewhere = await request.post(`${API_BASE}/api/approvals/requests/${requestId}/decision`, { headers, data: { decision: "Approved", comment: "Duyệt ở thiết bị khác", expectedStep: 1 } });
  expect(elsewhere.status()).toBe(200);

  const responsePromise = page.waitForResponse((r) => r.url().includes(`/api/approvals/requests/${requestId}/decision`));
  await page.locator('#modal-root button[type="submit"]').first().click();
  expect((await responsePromise).status()).toBe(409);
  await expect(page.locator("#modal-root [data-error-summary]")).not.toBeEmpty();

  const detail = await (await request.get(`${API_BASE}/api/approvals/requests/${requestId}`, { headers })).json();
  expect(detail.currentStep, "phiếu không bị duyệt thêm một cấp").toBe(2);
  expect(detail.status).toBe("Pending");
  expectNoCriticalIssues(issues, "phê duyệt 409");
});
