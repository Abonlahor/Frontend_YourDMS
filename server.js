const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const defaultRoot = path.join(__dirname, "public");
const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml"
};

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(value));
}

async function proxyApi(request, response, requestUrl, apiBaseUrl) {
  if (!apiBaseUrl) {
    return sendJson(response, 503, {
      message: "API chưa được cấu hình. Hãy đặt biến môi trường API_BASE_URL."
    });
  }

  let upstreamUrl;
  try {
    upstreamUrl = new URL(requestUrl.pathname + requestUrl.search, apiBaseUrl);
  } catch {
    return sendJson(response, 500, { message: "API_BASE_URL không hợp lệ." });
  }

  const headers = {};
  // X-Client-App phải tới BE: thiếu header này BE coi request không phải từ Web và bỏ qua kiểm tra quyền truy cập Web (CanAccessWebPortal).
  for (const name of ["accept", "authorization", "content-type", "x-client-app", "x-company-id", "x-company-group-id", "idempotency-key"]) {
    if (request.headers[name]) headers[name] = request.headers[name];
  }

  try {
    const upstreamResponse = await fetch(upstreamUrl, {
      method: request.method,
      headers,
      body: ["GET", "HEAD"].includes(request.method) ? undefined : request,
      duplex: ["GET", "HEAD"].includes(request.method) ? undefined : "half",
      signal: AbortSignal.timeout(30000)
    });

    const responseHeaders = {
      "Content-Type": upstreamResponse.headers.get("content-type") || "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    };
    // Giữ tên tệp tải về (xuất báo cáo, CSV) do BE đặt.
    const contentDisposition = upstreamResponse.headers.get("content-disposition");
    if (contentDisposition) responseHeaders["Content-Disposition"] = contentDisposition;
    response.writeHead(upstreamResponse.status, responseHeaders);
    if (request.method === "HEAD" || upstreamResponse.status === 204) {
      return response.end();
    }
    response.end(Buffer.from(await upstreamResponse.arrayBuffer()));
  } catch (error) {
    console.error("API proxy request failed:", error.message);
    sendJson(response, 502, { message: "Không thể kết nối API. Vui lòng thử lại." });
  }
}

function createAppServer(options = {}) {
  const root = options.root || defaultRoot;
  const apiBaseUrl = options.apiBaseUrl ?? process.env.API_BASE_URL;

  return http.createServer(async (request, response) => {
    const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);

    if (requestUrl.pathname === "/healthz") {
      return sendJson(response, 200, { status: "ok" });
    }

    if (requestUrl.pathname === "/config") {
      return sendJson(response, 200, { apiConfigured: Boolean(apiBaseUrl) });
    }

    if (requestUrl.pathname.startsWith("/api/")) {
      return proxyApi(request, response, requestUrl, apiBaseUrl);
    }

    const requestedPath = requestUrl.pathname === "/" ? "index.html" : requestUrl.pathname.slice(1);
    const filePath = path.resolve(root, requestedPath);
    if (!filePath.startsWith(root + path.sep) && filePath !== path.join(root, "index.html")) {
      response.writeHead(403);
      return response.end("Forbidden");
    }

    fs.readFile(filePath, (error, content) => {
      if (error) {
        if (error.code === "ENOENT") {
          response.writeHead(404);
          return response.end("Not found");
        }
        response.writeHead(500);
        return response.end("Unable to read file");
      }

      response.writeHead(200, {
        "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      });
      response.end(content);
    });
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const apiBaseUrl = process.env.API_BASE_URL;
  const server = createAppServer({ apiBaseUrl });
  server.listen(port, () => {
    console.log(`YourDMS is running at http://localhost:${port}`);
    if (!apiBaseUrl) console.warn("Set API_BASE_URL to connect to the backend API.");
  });

  // Đóng kết nối sạch khi container Linux nhận tín hiệu dừng
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.on(signal, () => {
      server.close(() => process.exit(0));
    });
  }
}

module.exports = { createAppServer };
