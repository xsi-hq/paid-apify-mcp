#!/usr/bin/env node
import readline from "node:readline";

const ALLOWED_ACTORS = Object.freeze([
  "pdf-to-markdown",
  "sitemap-url-extractor",
  "ats-jobs-api",
  "tech-stack-detector",
  "domain-rdap-checker",
  "website-brand-kit",
  "saas-pricing-page-extractor",
  "official-company-registries",
  "agent-readiness-audit",
  "web-bot-auth-identity-monitor",
  "mcp-remote-conformance-interop-qa",
  "erc8004-agent-registration-validator",
  "agents-md-validator",
  "agent-skills-discovery",
  "mcp-server-card-validator",
  "oauth-protected-resource-validator",
  "c2pa-ai-disclosure-validator",
  "x402-payment-requirements-verifier",
  "agent-tool-schema-linter",
  "mcp-tool-change-monitor",
  "openapi-spec-finder-diff",
  "federal-register-ecfr-for-agents"
]);

const REJECTED_ACTORS = Object.freeze([
  "ai-visibility-tracker",
  "google-ads-transparency",
  "ad-signals-clay",
  "website-screenshot-api",
]);

const TOOLS = [
  {
    name: "list_paid_actors",
    description: "List the 22 public paid XSI-Ai Apify Actors. The buyer pays on Apify with their own APIFY_TOKEN. No Base USDC wallet is required.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "run_paid_actor",
    description: "Run one allowed paid XSI-Ai Apify Actor. Uses APIFY_TOKEN from the environment. The buyer pays on Apify. Default maxTotalChargeUsd is 1.",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string", description: "Actor slug from the public catalog" },
        input: { type: "object", description: "Actor input" },
        maxTotalChargeUsd: { type: "number", description: "Spend cap in USD. Default 1." },
      },
      required: ["slug"],
      additionalProperties: false,
    },
  },
];

function send(message) {
  process.stdout.write(JSON.stringify(message) + "\n");
}

function textResult(value, isError = false) {
  return {
    content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }],
    isError,
  };
}

function assertAllowed(slug) {
  if (typeof slug !== "string" || REJECTED_ACTORS.includes(slug) || !ALLOWED_ACTORS.includes(slug)) {
    throw new Error(`Actor is not an allowed paid XSI-Ai Actor: ${slug}`);
  }
}

async function runActor(args) {
  const slug = args?.slug;
  assertAllowed(slug);
  const token = process.env.APIFY_TOKEN;
  if (!token) {
    throw new Error("APIFY_TOKEN is required. The buyer supplies their own Apify token.");
  }
  const maxTotalChargeUsd = args?.maxTotalChargeUsd ?? 1;
  if (!(typeof maxTotalChargeUsd === "number" && Number.isFinite(maxTotalChargeUsd) && maxTotalChargeUsd > 0)) {
    throw new Error("maxTotalChargeUsd must be a positive number");
  }
  const baseUrl = process.env.APIFY_BASE_URL || "https://api.apify.com";
  const url = new URL(`/v2/acts/xsi~${encodeURIComponent(slug)}/run-sync-get-dataset-items`, baseUrl);
  url.searchParams.set("maxTotalChargeUsd", String(maxTotalChargeUsd));
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args?.input ?? {}),
  });
  const raw = await response.text();
  let data = raw;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  if (!response.ok) {
    throw new Error(`Apify request failed with HTTP ${response.status}`);
  }
  return data;
}

async function handle(message) {
  if (!message || typeof message !== "object") return;
  const { id, method, params } = message;
  if (method === "notifications/initialized" || method === "notifications/cancelled") return;
  if (id === undefined) return;
  try {
    if (method === "initialize") {
      send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: params?.protocolVersion || "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "paid-apify-mcp", version: "1.0.0" },
        },
      });
      return;
    }
    if (method === "ping") {
      send({ jsonrpc: "2.0", id, result: {} });
      return;
    }
    if (method === "tools/list") {
      send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
      return;
    }
    if (method === "tools/call") {
      const name = params?.name;
      const args = params?.arguments || {};
      if (name === "list_paid_actors") {
        send({
          jsonrpc: "2.0",
          id,
          result: textResult({
            count: ALLOWED_ACTORS.length,
            actors: ALLOWED_ACTORS,
            payment: "The buyer uses their own Apify token and pays on Apify. No Base USDC wallet is required.",
            catalog: "https://xsi-hq.github.io/paid-apify-catalog/",
            site: "https://xsi-ai.com",
          }),
        });
        return;
      }
      if (name === "run_paid_actor") {
        try {
          const data = await runActor(args);
          send({ jsonrpc: "2.0", id, result: textResult(data) });
        } catch (error) {
          send({ jsonrpc: "2.0", id, result: textResult(error.message, true) });
        }
        return;
      }
      send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${name}` } });
      return;
    }
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown method: ${method}` } });
  } catch (error) {
    send({ jsonrpc: "2.0", id, error: { code: -32603, message: error.message } });
  }
}

const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let message;
  try { message = JSON.parse(trimmed); } catch {
    send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
    return;
  }
  handle(message);
});
