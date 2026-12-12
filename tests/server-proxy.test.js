import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createAppServer } = require("../server.js");

function listenServer(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

function rawGet(baseUrl, rawPath) {
  const url = new URL(baseUrl);
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: rawPath,
      method: "GET"
    }, (res) => {
      res.resume();
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("server serves frontend assets with no-store cache headers and blocks path traversal", async () => {
  const appServer = createAppServer({ apiBaseUrl: "" });
  const baseUrl = await listenServer(appServer);
  try {
    const jsRes = await fetch(`${baseUrl}/js/views-distribution.js`);
    assert.equal(jsRes.status, 200);
    assert.equal(jsRes.headers.get("cache-control"), "no-store");
    assert.match(jsRes.headers.get("content-type") || "", /text\/javascript/);

    const travRes = await rawGet(baseUrl, "/../package.json");
    assert.ok([403, 404].includes(travRes.status));
    const directRes = await fetch(`${baseUrl}/package.json`);
    assert.equal(directRes.status, 404);
  } finally {
    await closeServer(appServer);
  }
});

test("server proxies province/ward and distributor endpoints to backend API", async () => {
  const mockBackend = http.createServer((req, res) => {
    if (req.url === "/api/dms/master/wards?provinceCode=62" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify([{ code: "62001", name: "Phường Long Xuyên", provinceCode: "62" }]));
    }
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "not found" }));
  });

  const apiBaseUrl = await listenServer(mockBackend);
  const appServer = createAppServer({ apiBaseUrl });
  const feUrl = await listenServer(appServer);
  try {
    const res = await fetch(`${feUrl}/api/dms/master/wards?provinceCode=62`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.length, 1);
    assert.equal(data[0].code, "62001");
  } finally {
    await closeServer(appServer);
    await closeServer(mockBackend);
  }
});

test("proxy chuyển tiếp X-Client-App và header phạm vi sang BE, trả lại Content-Disposition cho tệp tải về", async () => {
  let received = null;
  const mockBackend = http.createServer((req, res) => {
    received = req.headers;
    res.writeHead(200, { "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=\"bao-cao.csv\"" });
    res.end("a,b");
  });
  const apiBaseUrl = await listenServer(mockBackend);
  const appServer = createAppServer({ apiBaseUrl });
  const feUrl = await listenServer(appServer);
  try {
    const res = await fetch(`${feUrl}/api/dms/data-transfer/outlets/export`, {
      headers: { "X-Client-App": "web", "X-Company-Id": "11111111-1111-1111-1111-111111111111", Authorization: "Bearer t" }
    });
    assert.equal(res.status, 200);
    assert.equal(received["x-client-app"], "web");
    assert.equal(received["x-company-id"], "11111111-1111-1111-1111-111111111111");
    assert.equal(received.authorization, "Bearer t");
    assert.equal(res.headers.get("content-disposition"), "attachment; filename=\"bao-cao.csv\"");
  } finally {
    await closeServer(appServer);
    await closeServer(mockBackend);
  }
});
