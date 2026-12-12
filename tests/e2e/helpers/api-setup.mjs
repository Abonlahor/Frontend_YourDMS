// Tạo dữ liệu kiểm thử qua API thật (database tạm của bộ E2E): vai trò, nhân sự, tài khoản giới hạn quyền.
import { expect } from "@playwright/test";
import { COMPANY, DEMO_PASSWORD, PERSONAS } from "../fixtures/accounts.mjs";
import { API_BASE, apiLogin, scopeHeaders } from "./app.mjs";

const RUN_ID = Date.now().toString(36);

/** Quyền đầy đủ 8 cờ cho một tài nguyên; truyền `overrides` để tắt từng cờ. */
export function permission(resource, overrides = {}) {
  return {
    resource,
    canSee: true, canView: true, canCreate: false, canUpdate: false, canDelete: false,
    canApprove: false, canExport: false, canRestore: false,
    ...overrides
  };
}

/**
 * Tạo vai trò + nhân sự + tài khoản web có đúng các quyền truyền vào ở công ty chính.
 * Trả về { username, password, roleId, employeeId }.
 */
export async function createLimitedUser(request, code, permissions, { companyId = COMPANY.main } = {}) {
  const adminToken = await apiLogin(request, PERSONAS.groupAdmin.username);
  const headers = scopeHeaders(adminToken, { companyId });
  const suffix = `${code}-${RUN_ID}`.toUpperCase().replace(/[^A-Z0-9-]/g, "");

  const roleRes = await request.post(`${API_BASE}/api/dms/roles`, { headers, data: { code: `E2E-${suffix}`, name: `E2E ${code}`, channel: "GT", permissions } });
  expect(roleRes.status(), `tạo vai trò ${code}: ${await roleRes.text()}`).toBe(201);
  const roleId = (await roleRes.json()).id;

  const empRes = await request.post(`${API_BASE}/api/dms/employees`, {
    headers, data: { employeeNumber: `E2E-${suffix}`, fullName: `Nhân sự E2E ${code}`, businessChannel: "GT", dmsRole: "SR", roleId }
  });
  expect(empRes.status(), `tạo nhân sự ${code}: ${await empRes.text()}`).toBe(201);
  const employeeId = (await empRes.json()).id;

  const username = `e2e_${code}_${RUN_ID}`.toLowerCase().replace(/[^a-z0-9_]/g, "_");
  const password = `${DEMO_PASSWORD}-e2e`;
  const userRes = await request.post(`${API_BASE}/api/auth/users`, {
    headers, data: { userName: username, password, role: "User", companyId, employeeId, canAccessWebPortal: true, roleIds: [roleId] }
  });
  expect([200, 201], `tạo tài khoản ${code}: ${await userRes.text()}`).toContain(userRes.status());
  return { username, password, roleId, employeeId };
}

/** Đặt hồ sơ ngành cho một công ty (GET rồi PUT lại cấu hình công ty với industryProfileCode mới). */
export async function setCompanyIndustry(request, companyId, industryProfileCode, username = PERSONAS.groupAdmin.username) {
  const token = await apiLogin(request, username);
  const headers = scopeHeaders(token, { companyId });
  const currentRes = await request.get(`${API_BASE}/api/dms/company-settings`, { headers });
  expect(currentRes.status(), `đọc cấu hình công ty ${companyId}`).toBe(200);
  const current = await currentRes.json();
  const res = await request.put(`${API_BASE}/api/dms/company-settings`, { headers, data: { ...current, industryProfileCode } });
  expect(res.status(), `đặt ngành ${industryProfileCode}: ${await res.text()}`).toBeLessThan(300);
}
