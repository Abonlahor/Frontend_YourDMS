import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };

test("DMS_ROLE_OPTIONS includes full hierarchy and functional roles, and attendance overview + data-transfer are wired", async () => {
  const { DMS_ROLE_OPTIONS, navigationGroups } = await import("../public/js/pages-config.js");
  for (const role of ["CD", "NSM", "RSM", "ASM", "SS", "NPP", "SR", "SO", "MKT", "KT"]) {
    assert.ok(DMS_ROLE_OPTIONS.includes(role), `Missing role ${role}`);
  }
  const pinned = navigationGroups.find((g) => g.id === "pinned");
  assert.ok(pinned?.items.some((i) => i.id === "attendance-overview"), "attendance-overview menu must be pinned below overview");

  const dashSrc = fs.readFileSync(path.join(process.cwd(), "public", "js", "views-dashboard-reports.js"), "utf8");
  assert.match(dashSrc, /\/api\/dms\/reports\/attendance-overview/);
  assert.match(dashSrc, /dataTransferButtonsHtml\("attendance-overview"/);

  const distSrc = fs.readFileSync(path.join(process.cwd(), "public", "js", "views-distribution.js"), "utf8");
  assert.match(distSrc, /dataTransferButtonsHtml\("outlets"\)/);
});

test("resolveActorDisplayName maps user/employee GUIDs to display names and DETAIL_HIDDEN_KEYS hides createdByEmployeeId", async () => {
  const { resolveActorDisplayName, state } = await import("../public/js/core.js");
  const empId = "11111111-2222-3333-4444-555555555555";
  state.userDirectory = { [empId]: "Lê Hoàng Phúc" };
  assert.equal(resolveActorDisplayName("", { createdByEmployeeId: empId }, "created"), "Lê Hoàng Phúc");
  assert.equal(resolveActorDisplayName("admin", {}, "created"), "admin");

  const tableSrc = fs.readFileSync(path.join(process.cwd(), "public", "js", "ui-table.js"), "utf8");
  assert.match(tableSrc, /createdByEmployeeId\|updatedByEmployeeId/);
});
