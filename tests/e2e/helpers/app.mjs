// Hàm dùng chung cho bộ E2E: đăng nhập qua giao diện, đổi công ty, mở trang, theo dõi lỗi console/mạng.
import { expect } from "@playwright/test";
import { DEMO_PASSWORD } from "../fixtures/accounts.mjs";

export const API_BASE = `http://localhost:${process.env.E2E_API_PORT || "5080"}`;

/**
 * Gắn bộ theo dõi lỗi cho trang: lỗi JavaScript, console.error và response API >= 500.
 * Response 4xx được ghi lại để test tự quyết định (403/409 có thể là hành vi đúng).
 */
export function watchPage(page) {
  const issues = { pageErrors: [], consoleErrors: [], serverErrors: [], clientErrors: [] };
  page.on("pageerror", (error) => issues.pageErrors.push(String(error?.message || error)));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    // Trình duyệt tự ghi console khi response 4xx/5xx; đã theo dõi riêng qua sự kiện response.
    if (/Failed to load resource/i.test(text)) return;
    issues.consoleErrors.push(text);
  });
  page.on("response", (response) => {
    const url = response.url();
    if (!url.includes("/api/")) return;
    const status = response.status();
    const entry = `${response.request().method()} ${new URL(url).pathname}${new URL(url).search} → ${status}`;
    if (status >= 500) issues.serverErrors.push(entry);
    else if (status >= 400) issues.clientErrors.push(entry);
  });
  return issues;
}

/** Khẳng định không có lỗi JavaScript, console.error hay response 5xx. */
export function expectNoCriticalIssues(issues, context = "") {
  const prefix = context ? `${context}: ` : "";
  expect(issues.pageErrors, `${prefix}lỗi JavaScript`).toEqual([]);
  expect(issues.consoleErrors, `${prefix}console.error`).toEqual([]);
  expect(issues.serverErrors, `${prefix}response 5xx`).toEqual([]);
}

/** Đăng nhập qua form đăng nhập và chờ shell ứng dụng sẵn sàng (menu đã render). */
export async function login(page, username, password = DEMO_PASSWORD) {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.goto("/");
  const form = page.locator("#login-form");
  await expect(form).toBeVisible();
  await form.locator("input[name=userName]").fill(username);
  await form.locator("input[name=password]").fill(password);
  await form.locator("button[type=submit]").click();
  await expect(page.locator("#app-shell")).toBeVisible();
  await waitForNavigation(page);
}

/** Chờ menu nghiệp vụ render xong (fail-closed: menu chỉ có khi workspace context sẵn sàng). */
export async function waitForNavigation(page) {
  await expect(page.locator("#navigation [data-page]").first()).toBeAttached({ timeout: 20_000 });
}

/** Danh sách mã trang đang có trên menu (đã lọc theo module và quyền). */
export async function listNavigationPages(page) {
  return page.$$eval("#navigation [data-page]", (buttons) => [...new Set(buttons.map((b) => b.dataset.page).filter(Boolean))]);
}

/** Mở trang theo mã menu và chờ trang tải xong (không còn khung đang tải). */
export async function openPage(page, pageId) {
  const exists = await page.locator(`#navigation [data-page="${pageId}"]`).count();
  if (!exists) throw new Error(`Menu không có trang ${pageId}`);
  await page.evaluate((id) => document.querySelector(`#navigation [data-page="${id}"]`)?.click(), pageId);
  await waitForPageSettled(page);
}

/** Chờ khung trang hiện tại render và các request đang chạy kết thúc. */
export async function waitForPageSettled(page) {
  await expect(page.locator("#page-content .page-view").first()).toBeAttached();
  await page.waitForLoadState("networkidle").catch(() => {});
  await expect(page.locator("#page-content .loading, #page-content [aria-busy=true]")).toHaveCount(0, { timeout: 15_000 }).catch(() => {});
}

/** Đổi công ty/tập đoàn bằng ô chọn ở topbar. value: id công ty hoặc "group:<id>". */
export async function switchWorkspace(page, value) {
  const switcher = page.locator("#company-switcher");
  await expect(switcher).toBeAttached();
  await switcher.selectOption(value);
  await waitForNavigation(page);
  await waitForPageSettled(page);
}

/** Lấy token đăng nhập trực tiếp qua API (dùng cho kiểm tra quyền phía BE). */
export async function apiLogin(request, username, password = DEMO_PASSWORD) {
  const response = await request.post(`${API_BASE}/api/auth/login`, {
    headers: { "X-Client-App": "web" },
    data: { userName: username, password, clientType: "web" }
  });
  expect(response.status(), `đăng nhập ${username}`).toBe(200);
  return (await response.json()).accessToken;
}

/** Gọi API với đúng một header phạm vi (X-Company-Id hoặc X-Company-Group-Id). */
export function scopeHeaders(token, { companyId, groupId } = {}) {
  const headers = { Authorization: `Bearer ${token}`, "X-Client-App": "web" };
  if (groupId) headers["X-Company-Group-Id"] = groupId;
  else if (companyId) headers["X-Company-Id"] = companyId;
  return headers;
}

/** Danh sách tab của trang đang mở (nút [data-tab] trong khung trang). */
export async function listTabs(page) {
  return page.$$eval("#page-content [data-tab]", (buttons) => [...new Set(buttons.map((b) => b.dataset.tab).filter(Boolean))]);
}

/** Mở một tab của trang hiện tại và chờ tải xong. */
export async function openTab(page, tabId) {
  await page.locator(`#page-content [data-tab="${tabId}"]`).first().click();
  await waitForPageSettled(page);
}
