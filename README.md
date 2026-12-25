# paid-apify-mcp

Local MCP server, stdio, for the 22 public paid XSI-Ai Apify Actors. An AI agent can run it with the buyer's own Apify token.

The buyer supplies their own Apify token in `APIFY_TOKEN`. The buyer pays on Apify. No Base USDC wallet is required.

## Start from GitHub

From a clone:

```bash
git clone https://github.com/xsi-hq/paid-apify-mcp.git
cd paid-apify-mcp
APIFY_TOKEN=your-apify-token node src/server.js
```

With npx, without an npm account:

```bash
APIFY_TOKEN=your-apify-token npx --yes github:xsi-hq/paid-apify-mcp
```

The server speaks MCP over stdio. It does not open a network port.

## Tools

- `list_paid_actors` lists the 22 paid Actors from the public catalog.
- `run_paid_actor` runs one Actor by slug. It calls `POST https://api.apify.com/v2/acts/xsi~<slug>/run-sync-get-dataset-items` with `maxTotalChargeUsd`, default `1`.

Only the 22 catalog slugs are allowed. These paused Actors are rejected: `ai-visibility-tracker`, `google-ads-transparency`, `ad-signals-clay`, `website-screenshot-api`.

## Links

- Apify profile: https://apify.com/xsi
- Node and Python client: https://github.com/xsi-hq/paid-apify-client
- Public catalog page: https://xsi-hq.github.io/paid-apify-catalog/
- Public site: https://xsi-ai.com

## License

MIT. Copyright (c) 2026 xsi.
