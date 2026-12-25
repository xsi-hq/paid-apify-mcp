import { spawn } from "node:child_process";
import http from "node:http";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function startMock() {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, body });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify([{ mocked: true }]));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, seen, baseUrl: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

function startServer(env) {
  const child = spawn(process.execPath, ["src/server.js"], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ["pipe", "pipe", "pipe"],
  });
  let buffer = "";
  const pending = [];
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line) continue;
      const message = JSON.parse(line);
      const waiter = pending.shift();
      if (waiter) waiter(message);
    }
  });
  function request(message) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout waiting for MCP response")), 5000);
      pending.push((response) => {
        clearTimeout(timer);
        resolve(response);
      });
      child.stdin.write(JSON.stringify(message) + "\n");
    });
  }
  return { child, request };
}

const mock = await startMock();
const mcp = startServer({ APIFY_TOKEN: "mock-token", APIFY_BASE_URL: mock.baseUrl });
try {
  const init = await mcp.request({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "local-mock", version: "1.0.0" } },
  });
  assert.equal(init.result.serverInfo.name, "paid-apify-mcp");
  assert.ok(init.result.capabilities.tools);
  mcp.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

  const listed = await mcp.request({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  const names = listed.result.tools.map((tool) => tool.name).sort();
  assert.deepEqual(names, ["list_paid_actors", "run_paid_actor"]);

  const actors = await mcp.request({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "list_paid_actors", arguments: {} },
  });
  const payload = JSON.parse(actors.result.content[0].text);
  assert.equal(payload.count, 22);
  assert.equal(payload.actors.length, 22);
  assert.equal(payload.site, "https://xsi-ai.com");

  const ran = await mcp.request({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "run_paid_actor", arguments: { slug: "pdf-to-markdown", input: { url: "https://example.com/a.pdf" } } },
  });
  assert.equal(Boolean(ran.result.isError), false);
  assert.deepEqual(JSON.parse(ran.result.content[0].text), [{ mocked: true }]);
  assert.equal(mock.seen.length, 1);
  assert.equal(mock.seen[0].method, "POST");
  assert.equal(mock.seen[0].url, "/v2/acts/xsi~pdf-to-markdown/run-sync-get-dataset-items?maxTotalChargeUsd=1");
  assert.equal(mock.seen[0].auth, "Bearer mock-token");

  for (const slug of ["ai-visibility-tracker", "google-ads-transparency", "ad-signals-clay", "website-screenshot-api"]) {
    const rejected = await mcp.request({
      jsonrpc: "2.0",
      id: slug,
      method: "tools/call",
      params: { name: "run_paid_actor", arguments: { slug } },
    });
    assert.equal(rejected.result.isError, true);
    assert.match(rejected.result.content[0].text, /not an allowed paid XSI-Ai Actor/);
  }
  assert.equal(mock.seen.length, 1);
  console.log("mcp mock checks passed");
} finally {
  mcp.child.kill();
  mock.server.close();
}
