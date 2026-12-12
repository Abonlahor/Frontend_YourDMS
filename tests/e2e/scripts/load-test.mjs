// Đo tải Phase 4: sinh N điểm bán qua API nhập CSV rồi đo thời gian phản hồi các API đang lọc/tìm/phân trang
// trong bộ nhớ. Chạy với BE cục bộ của bộ E2E (scripts/start-backend.mjs), không chạy trên môi trường thật.
//
//   node scripts/load-test.mjs                 # mặc định 100.000 điểm bán, 5 lần đo mỗi API
//   LOAD_OUTLETS=20000 LOAD_RUNS=3 node scripts/load-test.mjs
//   LOAD_SKIP_SEED=1 node scripts/load-test.mjs  # chỉ đo, không sinh thêm dữ liệu
import { COMPANY, DEMO_PASSWORD, PERSONAS } from "../fixtures/accounts.mjs";

const API = `http://localhost:${process.env.E2E_API_PORT || "5080"}`;
const TARGET = Number(process.env.LOAD_OUTLETS || 100_000);
const RUNS = Number(process.env.LOAD_RUNS || 5);
const BATCH = Number(process.env.LOAD_BATCH || 5_000);
const THRESHOLD_MS = Number(process.env.LOAD_THRESHOLD_MS || 2_000);

async function login() {
  const res = await fetch(`${API}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Client-App": "web" },
    body: JSON.stringify({ userName: PERSONAS.groupAdmin.username, password: DEMO_PASSWORD, clientType: "web" })
  });
  if (!res.ok) throw new Error(`Đăng nhập thất bại: ${res.status}`);
  return (await res.json()).accessToken;
}

const token = await login();
const headers = { Authorization: `Bearer ${token}`, "X-Client-App": "web", "X-Company-Id": COMPANY.main, "Content-Type": "application/json" };

async function call(path, init = {}) {
  const started = performance.now();
  const res = await fetch(`${API}${path}`, { headers, ...init });
  const body = await res.text();
  return { status: res.status, ms: performance.now() - started, bytes: body.length, body };
}

async function countOutlets() {
  const r = await call("/api/dms/outlets?page=1&pageSize=50");
  return JSON.parse(r.body).total;
}

// 1. Sinh dữ liệu: điểm bán GT/MT với tên và địa chỉ có dấu để thử tìm kiếm không phân biệt dấu.
if (process.env.LOAD_SKIP_SEED !== "1") {
  let existing = await countOutlets();
  console.log(`Điểm bán hiện có: ${existing}. Mục tiêu: ${TARGET}.`);
  const streets = ["Nguyễn Trãi", "Lê Lợi", "Trần Hưng Đạo", "Hai Bà Trưng", "Võ Văn Tần", "Điện Biên Phủ"];
  const types = ["Retail", "MiniMart", "Grocery", "Supermarket", "Pharmacy"];
  let batchNo = 0;
  while (existing < TARGET) {
    const size = Math.min(BATCH, TARGET - existing);
    const lines = ["Code,Name,Channel,OutletType,Phone,Address,Status"];
    for (let i = 0; i < size; i += 1) {
      const n = existing + i + 1;
      lines.push([`LOAD-${String(n).padStart(6, "0")}`, `Tạp hóa Tải ${n}`, n % 5 === 0 ? "MT" : "GT", types[n % types.length],
        `09${String(n).padStart(8, "0")}`, `"${n % 300} ${streets[n % streets.length]}, TP.HCM"`, "Active"].join(","));
    }
    const r = await call("/api/dms/data-transfer/outlets/import", { method: "POST", body: JSON.stringify({ csvContent: lines.join("\n") }) });
    batchNo += 1;
    if (r.status !== 200) throw new Error(`Lô ${batchNo} nhập lỗi ${r.status}: ${r.body.slice(0, 300)}`);
    existing += size;
    console.log(`Lô ${batchNo}: +${size} điểm bán (${Math.round(r.ms)} ms), tổng ${existing}`);
  }
}

// 2. Đo các API đọc trên dữ liệu lớn.
const total = await countOutlets();
const cases = [
  ["Điểm bán: trang 1", "/api/dms/outlets?page=1&pageSize=50"],
  ["Điểm bán: trang 200 (200 dòng/trang)", "/api/dms/outlets?page=200&pageSize=200"],
  ["Điểm bán: tìm không dấu", `/api/dms/outlets?page=1&pageSize=50&search=${encodeURIComponent("tai 9999")}`],
  ["Điểm bán: sắp xếp theo tên giảm dần", "/api/dms/outlets?page=1&pageSize=50&sortBy=name&sortDir=desc"],
  ["Điểm bán: lọc trường tùy chỉnh", "/api/dms/outlets?page=1&pageSize=50&cf.shop_size=Lớn"],
  ["Điểm bán nháp: trang 1", "/api/dms/outlets/drafts?page=1&pageSize=50"],
  ["Bảng giá: phân trang", "/api/dms/prices?page=1&pageSize=50"],
  ["Đơn hàng: phân trang", "/api/dms/orders?page=1&pageSize=50"],
  ["Tồn kho: phân trang", "/api/dms/inventory?page=1&pageSize=50&distributorId=d0000001-0000-0000-0000-000000000001"],
  ["Viếng thăm: tìm", `/api/dms/visits?search=${encodeURIComponent("tải")}`],
  ["Tần suất viếng thăm: tìm", `/api/dms/visit-plans?page=1&pageSize=50&search=${encodeURIComponent("tải")}`],
  ["POSM: tìm", `/api/dms/posm?search=${encodeURIComponent("tải")}`],
  ["Lead: tìm", `/api/crm/leads?search=${encodeURIComponent("tải")}`],
  ["Phiếu duyệt: tìm", `/api/approvals/requests?page=1&pageSize=50&search=${encodeURIComponent("tải")}`],
  ["Doanh số theo ngày", "/api/dms/reports/sales-daily"],
  ["Xuất CSV điểm bán", "/api/dms/data-transfer/outlets/export"]
];

console.log(`\nĐo trên ${total} điểm bán, ${RUNS} lần mỗi API, ngưỡng ${THRESHOLD_MS} ms (p95).`);
const results = [];
for (const [label, path] of cases) {
  const times = [];
  let status = 0;
  let bytes = 0;
  for (let i = 0; i < RUNS; i += 1) {
    const r = await call(path);
    status = r.status;
    bytes = r.bytes;
    times.push(r.ms);
  }
  times.sort((a, b) => a - b);
  const p50 = times[Math.floor((times.length - 1) / 2)];
  const p95 = times[Math.min(times.length - 1, Math.ceil(times.length * 0.95) - 1)];
  results.push({ label, status, p50: Math.round(p50), p95: Math.round(p95), kb: Math.round(bytes / 1024), over: p95 > THRESHOLD_MS });
}

console.log("| API | Status | p50 (ms) | p95 (ms) | Dung lượng (KB) | Vượt ngưỡng |");
console.log("|---|---|---|---|---|---|");
for (const r of results) console.log(`| ${r.label} | ${r.status} | ${r.p50} | ${r.p95} | ${r.kb} | ${r.over ? "Có" : "Không"} |`);
const failed = results.filter((r) => r.over || r.status >= 500);
if (failed.length) {
  console.log(`\n${failed.length} API vượt ngưỡng hoặc lỗi 5xx.`);
  process.exitCode = 1;
}
