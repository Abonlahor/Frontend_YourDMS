import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = path.join(projectRoot, "public");

function listFrontendModules() {
  const jsDir = path.join(publicDir, "js");
  const moduleFiles = fs.readdirSync(jsDir)
    .filter((name) => name.endsWith(".js"))
    .map((name) => path.join(jsDir, name));
  return [path.join(publicDir, "app.js"), ...moduleFiles];
}

function checkModuleSyntax(filePath) {
  try {
    execFileSync(process.execPath, ["--input-type=module", "--check"], {
      input: fs.readFileSync(filePath),
      stdio: ["pipe", "pipe", "pipe"]
    });
    return "";
  } catch (error) {
    return String(error.stderr || error.message);
  }
}

test("Toàn bộ tệp JavaScript giao diện (app.js và public/js) hợp lệ cú pháp ES module khi trình duyệt tải", () => {
  // Chuẩn bị
  const files = listFrontendModules();

  // Thực thi
  const failures = files
    .map((filePath) => ({ filePath, message: checkModuleSyntax(filePath) }))
    .filter((result) => result.message);

  // Xác nhận
  assert.equal(files.length > 1, true, "Phải tìm thấy các tệp giao diện cần kiểm tra");
  assert.deepEqual(
    failures.map((f) => `${path.relative(projectRoot, f.filePath)}: ${f.message.split("\n").slice(0, 4).join(" ")}`),
    [],
    "Có tệp giao diện lỗi cú pháp"
  );
});

test("Bộ kiểm tra cú pháp phát hiện được lỗi dùng await trong hàm không khai báo async", () => {
  // Chuẩn bị: mô phỏng đúng lỗi đã từng xuất hiện ở bộ xử lý click của app.js
  const brokenSource = 'document.addEventListener("click", (event) => { await Promise.resolve(event); });';

  // Thực thi
  let errorOutput = "";
  try {
    execFileSync(process.execPath, ["--input-type=module", "--check"], { input: brokenSource, stdio: ["pipe", "pipe", "pipe"] });
  } catch (error) {
    errorOutput = String(error.stderr || error.message);
  }

  // Xác nhận
  assert.match(errorOutput, /SyntaxError/);
});

test("Tệp server.js hợp lệ cú pháp và package.json gốc không ép server.js CommonJS chạy như ES module", () => {
  // Chuẩn bị
  const serverPath = path.join(projectRoot, "server.js");
  const serverSource = fs.readFileSync(serverPath, "utf8");
  const rootPackage = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));

  // Thực thi
  const usesCommonJs = /\brequire\(/.test(serverSource);
  execFileSync(process.execPath, ["--check", serverPath], { stdio: ["pipe", "pipe", "pipe"] });

  // Xác nhận
  if (usesCommonJs) {
    assert.notEqual(rootPackage.type, "module", "server.js dùng require nên package.json gốc không được khai báo type: module");
  }
});
