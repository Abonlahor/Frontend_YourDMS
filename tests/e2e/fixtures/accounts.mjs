// Tài khoản và khóa kiểm thử cho bộ E2E. Chỉ dùng với BE cục bộ + database tạm (scripts/start-backend.mjs).
// Mật khẩu tài khoản demo lấy từ DummyDataSeeder.DefaultDummyPassword của BE.
export const E2E_JWT_SECRET = "yourdms-e2e-only-jwt-secret-0123456789abcdef";
export const DEMO_PASSWORD = "DummyTest@1234";
export const E2E_ADMIN = { username: "e2e_admin", password: "E2eAdmin@1234" };

export const COMPANY_GROUP = "aaaaaaaa-0000-0000-0000-000000000001";

export const COMPANY = {
  main: "11111111-1111-1111-1111-111111111111",
  beverage: "22222222-0000-0000-0000-000000000002",
  saas: "33333333-0000-0000-0000-000000000003"
};

// Persona theo dữ liệu mẫu: vai trò, phạm vi và mục đích kiểm thử.
export const PERSONAS = {
  groupAdmin: { username: "tni_group_admin", label: "Admin tập đoàn TNI-GROUP" },
  saasAdmin: { username: "saas_admin", label: "Admin công ty độc lập SaaS" },
  rsm: { username: "gt_rsm_nam", label: "Quản lý vùng GT (DmsManager)" },
  supervisor: { username: "gt_ss_hcm", label: "Giám sát bán hàng (DmsManager)" },
  salesRep: { username: "gt_sr_binhthanh", label: "Nhân viên bán hàng có quyền web" },
  salesRepNoWeb: { username: "gt_sr_quan1", label: "Nhân viên bán hàng không có quyền web" },
  kam: { username: "mt_kam_hcm", label: "KAM kênh MT (DmsManager)" }
};
