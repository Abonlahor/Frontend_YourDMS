// Khởi động BE YourDMS cục bộ cho bộ E2E: SQLite tạm, dữ liệu mẫu, khóa JWT kiểm thử.
// Biến môi trường: BACKEND_DIR (mặc định ../../../../backend_YourDMS), E2E_DB_PATH, E2E_API_PORT, DOTNET_ROOT.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { E2E_ADMIN, E2E_JWT_SECRET } from "../fixtures/accounts.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(process.env.BACKEND_DIR || path.join(here, "../../../../backend_YourDMS"));
const projectDir = path.join(backendDir, "Main", "YourDms.Api");
const port = process.env.E2E_API_PORT || "5080";
const dbPath = process.env.E2E_DB_PATH || path.join(tmpdir(), "yourdms-e2e", "e2e.db");

if (!existsSync(projectDir)) {
  console.error(`Không tìm thấy BE tại ${projectDir}. Đặt BACKEND_DIR trỏ tới repository backend_YourDMS.`);
  process.exit(1);
}

// Database tạm luôn tạo mới để dữ liệu mẫu đồng nhất giữa các lần chạy (đặt E2E_KEEP_DB=1 để giữ lại).
mkdirSync(path.dirname(dbPath), { recursive: true });
if (process.env.E2E_KEEP_DB !== "1") {
  for (const suffix of ["", "-shm", "-wal"]) rmSync(dbPath + suffix, { force: true });
}

const userDotnet = path.join(homedir(), ".dotnet");
const dotnetRoot = process.env.DOTNET_ROOT || (existsSync(userDotnet) ? userDotnet : "");
const env = {
  ...process.env,
  ASPNETCORE_ENVIRONMENT: "Development",
  ASPNETCORE_URLS: `http://localhost:${port}`,
  ConnectionStrings__DefaultConnection: `Data Source=${dbPath}`,
  Auth__JwtSecret: E2E_JWT_SECRET,
  INITIAL_ADMIN_USERNAME: E2E_ADMIN.username,
  INITIAL_ADMIN_PASSWORD: E2E_ADMIN.password,
  Cors__AllowedOrigins__0: "http://localhost:3999"
};
if (dotnetRoot) {
  env.DOTNET_ROOT = dotnetRoot;
  env.PATH = `${dotnetRoot}${path.delimiter}${env.PATH || env.Path || ""}`;
}

const extraArgs = process.env.E2E_BE_NO_BUILD === "1" ? ["--no-build"] : [];
const child = spawn("dotnet", ["run", "--no-launch-profile", ...extraArgs], { cwd: projectDir, env, stdio: "inherit", shell: process.platform === "win32" });
const stop = () => child.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
child.on("exit", (code) => process.exit(code ?? 0));
