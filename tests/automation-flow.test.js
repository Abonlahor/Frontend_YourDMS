import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };

test("Automation Flow is registered as a dedicated module in navigationGroups and permissions", async () => {
  const { navigationGroups, PERMISSION_RESOURCES } = await import("../public/js/pages-config.js");
  const autoGroup = navigationGroups.find((g) => g.id === "automation-group");
  assert.ok(autoGroup, "automation-group must exist as a separate group");
  assert.equal(autoGroup.adminOnly, true);
  assert.ok(autoGroup.items.some((i) => i.id === "automation"));
  assert.ok(PERMISSION_RESOURCES.some((r) => r.key === "automation"));

  const appSrc = fs.readFileSync(path.join(process.cwd(), "public", "app.js"), "utf8");
  assert.match(appSrc, /state\.page === "automation"[\s\S]*renderAutomationPage/);
});
