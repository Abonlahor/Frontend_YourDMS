import test from "node:test";
import assert from "node:assert/strict";
import { resolveFieldTooltip } from "../public/js/field-tooltips.js";

test("resolveFieldTooltip returns structured meaning, params, and rules for key DMS fields", () => {
  const gps = resolveFieldTooltip("allowedGpsRadiusMeters", "Sai số GPS cho phép (m)");
  assert.ok(gps);
  assert.match(gps.meaning, /GPS/i);
  assert.match(gps.params, /mét/);
  assert.match(gps.rules, /kế thừa/i);

  const cycle = resolveFieldTooltip("cycleType", "Chu kỳ");
  assert.ok(cycle);
  assert.match(cycle.rules, /1 lần theo lịch/);

  const byLabel = resolveFieldTooltip("", "Điểm bắt đầu (Start location)");
  assert.ok(byLabel);
  assert.match(byLabel.rules, /NPP/);
});
