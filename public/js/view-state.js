import { state } from "./core.js";

/**
 * State riêng theo màn hình (Phase 3a).
 *
 * Mỗi màn hình đã chuyển đổi giữ trang, cỡ trang, tìm kiếm, sắp xếp, bộ lọc và dữ liệu trong một object riêng
 * theo khóa màn hình, thay vì dùng chung `state.pageData`, `state.pageNumber`, `state.search`... toàn app.
 * - Object gắn với workspace (công ty hoặc tập đoàn): đổi workspace thì nhận object mới, không lẫn dữ liệu.
 * - Điều hướng sang trang khác hoặc đổi tab gọi `resetViewStates()` để giữ hành vi cũ (mở trang là trang 1, ô tìm kiếm trống).
 * - Render lại cùng màn hình (ví dụ sau khi lưu) giữ nguyên trang và bộ lọc đang xem.
 * Các màn hình chưa chuyển vẫn dùng state chung đến vertical slice của chúng.
 */

export const PAGE_SIZE_OPTIONS = Object.freeze([50, 100, 200]);

const viewStates = new Map();

/** Khóa workspace hiện tại: công ty hoặc tập đoàn. */
export function workspaceScopeKey() {
  return state.groupId ? `group:${state.groupId}` : `company:${state.companyId || ""}`;
}

function createDefaults(defaults = {}) {
  // Sao chép sâu để bộ lọc lồng nhau (ví dụ customFields) không dùng chung tham chiếu giữa các lần tạo.
  const { filters = {}, ...rest } = typeof structuredClone === "function"
    ? structuredClone(defaults || {})
    : JSON.parse(JSON.stringify(defaults || {}));
  return {
    pageNumber: 1,
    pageSize: 50,
    search: "",
    sortBy: "",
    sortDir: "asc",
    rows: [],
    total: 0,
    ...rest,
    filters: { ...filters }
  };
}

/**
 * Lấy (hoặc tạo) state của màn hình theo khóa. `defaults` chỉ dùng khi tạo mới.
 * Ví dụ: `const view = getViewState("products", { filters: { kind: "all" } });`
 */
export function getViewState(key, defaults = {}) {
  const scope = workspaceScopeKey();
  const existing = viewStates.get(key);
  if (existing && existing.scope === scope) return existing.value;
  const value = createDefaults(defaults);
  viewStates.set(key, { scope, value });
  return value;
}

/** Xóa state của một màn hình (khóa cụ thể) hoặc của mọi màn hình (không truyền khóa). */
export function resetViewStates(key = "") {
  if (key) viewStates.delete(key);
  else viewStates.clear();
}

/** Cỡ trang hợp lệ 50/100/200 (giá trị lạ đưa về 50, giống BE). */
export function normalizePageSize(value) {
  const size = Number(value);
  if (size > 100) return 200;
  if (size > 50) return 100;
  return 50;
}

/** Cột trường tùy chỉnh trên bảng có khóa `customFields.<mã>`; BE nhận `sortBy=cf.<mã>`. */
export function toServerSortKey(sortBy) {
  const key = String(sortBy || "").trim();
  if (!key) return "";
  if (/^customFields\./i.test(key)) return `cf.${key.slice("customFields.".length)}`;
  return key;
}

/**
 * Tham số lọc trường tùy chỉnh. `customFilters` dạng `{ "<mã>": "giá trị" | { from, to } }`;
 * giá trị rỗng bị bỏ qua. Trả về các cặp `cf.<mã>`, `cf.<mã>.from`, `cf.<mã>.to`.
 */
export function customFieldFilterEntries(customFilters = {}) {
  const entries = [];
  for (const [key, raw] of Object.entries(customFilters || {})) {
    if (!/^[a-z][a-z0-9_]{1,59}$/.test(String(key))) continue;
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      const from = String(raw.from ?? "").trim();
      const to = String(raw.to ?? "").trim();
      if (from) entries.push([`cf.${key}.from`, from]);
      if (to) entries.push([`cf.${key}.to`, to]);
      continue;
    }
    const value = String(raw ?? "").trim();
    if (value) entries.push([`cf.${key}`, value]);
  }
  return entries;
}

/**
 * Query string cho API danh sách phân trang: page, pageSize, search, sortBy/sortDir và bộ lọc trường tùy chỉnh
 * (`view.filters.customFields`). `extra` thêm tham số riêng của màn hình (giá trị rỗng bị bỏ qua).
 */
export function buildListQuery(view, extra = {}) {
  const params = new URLSearchParams({
    page: String(Math.max(1, Number(view?.pageNumber) || 1)),
    pageSize: String(normalizePageSize(view?.pageSize))
  });
  const search = String(view?.search || "").trim();
  if (search) params.set("search", search);
  const sortBy = toServerSortKey(view?.sortBy);
  if (sortBy) {
    params.set("sortBy", sortBy);
    params.set("sortDir", String(view?.sortDir).toLowerCase() === "desc" ? "desc" : "asc");
  }
  for (const [key, value] of customFieldFilterEntries(view?.filters?.customFields)) params.set(key, value);
  for (const [key, value] of Object.entries(extra || {})) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  return params;
}

/** Số bộ lọc trường tùy chỉnh đang bật (hiển thị trên nút "Bộ lọc"). */
export function countActiveCustomFilters(view) {
  return new Set(customFieldFilterEntries(view?.filters?.customFields).map(([key]) => key.split(".")[1])).size;
}
