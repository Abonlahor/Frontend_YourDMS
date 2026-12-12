// Smoke: mỗi persona mở lần lượt mọi trang trên menu của mình với BE thật.
// Đạt khi không có lỗi JavaScript, console.error, response 5xx và không hiện khung lỗi tải trang.
import { test, expect } from "@playwright/test";
import { COMPANY, COMPANY_GROUP, PERSONAS } from "../fixtures/accounts.mjs";
import { expectNoCriticalIssues, listNavigationPages, listTabs, login, openPage, openTab, switchWorkspace, watchPage } from "../helpers/app.mjs";

const scenarios = [
  { name: "admin tập đoàn ở công ty chính", persona: PERSONAS.groupAdmin },
  { name: "admin tập đoàn ở chế độ tập đoàn", persona: PERSONAS.groupAdmin, workspace: `group:${COMPANY_GROUP}` },
  { name: "admin tập đoàn ở công ty Đồ uống", persona: PERSONAS.groupAdmin, workspace: COMPANY.beverage },
  { name: "admin công ty độc lập SaaS", persona: PERSONAS.saasAdmin },
  { name: "quản lý vùng GT", persona: PERSONAS.rsm },
  { name: "KAM kênh MT", persona: PERSONAS.kam },
  { name: "nhân viên bán hàng có quyền web", persona: PERSONAS.salesRep }
];

for (const scenario of scenarios) {
  test(`smoke mọi trang: ${scenario.name}`, async ({ page }) => {
    test.setTimeout(240_000);
    const issues = watchPage(page);
    await login(page, scenario.persona.username);
    if (scenario.workspace) await switchWorkspace(page, scenario.workspace);
    const pages = await listNavigationPages(page);
    expect(pages.length, "menu có ít nhất một trang").toBeGreaterThan(0);
    test.info().annotations.push({ type: "trang", description: pages.join(", ") });
    const failedPages = [];
    let visited = 0;
    const check = async (label, before) => {
      visited += 1;
      const errorFrames = await page.locator("#page-content .error-state").count();
      const newServer = issues.serverErrors.slice(before.serverErrors);
      const newJs = issues.pageErrors.slice(before.pageErrors).concat(issues.consoleErrors.slice(before.consoleErrors));
      if (errorFrames || newServer.length || newJs.length) {
        const frameText = errorFrames ? await page.locator("#page-content .error-state").first().innerText() : "";
        failedPages.push({ page: label, frameText, newServer, newJs });
      }
    };
    const snapshot = () => ({ pageErrors: issues.pageErrors.length, consoleErrors: issues.consoleErrors.length, serverErrors: issues.serverErrors.length });
    for (const pageId of pages) {
      let before = snapshot();
      await openPage(page, pageId);
      await check(pageId, before);
      // Mở lần lượt mọi tab của trang.
      const tabs = await listTabs(page);
      for (const tabId of tabs) {
        before = snapshot();
        await openTab(page, tabId);
        await check(`${pageId} › ${tabId}`, before);
      }
    }
    test.info().annotations.push({ type: "số màn đã mở", description: String(visited) });
    test.info().annotations.push({ type: "4xx", description: [...new Set(issues.clientErrors)].join("\n") || "không có" });
    expect(failedPages, `các trang lỗi của ${scenario.name}`).toEqual([]);
    expectNoCriticalIssues(issues, scenario.name);
  });
}
