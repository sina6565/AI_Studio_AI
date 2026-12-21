# MCP in SINA AI STUDIO

SINA speaks the Model Context Protocol (MCP) in both directions. All of it is **off by default**.

| Part | What it does | Switch | Code |
|---|---|---|---|
| **MCP client** | The game builder agent can call tools on external MCP servers that the admin configured, as `mcp__<server>__<tool>` | `MCP_ENABLED=true` + `MCP_SERVERS_JSON` | `backend/src/mcp/client/` |
| **Studio MCP server** | External agents (Claude Desktop, Cursor, other agents) can ask SINA to build a website, a game, an image or speech, and read job status | `SINA_MCP_SERVER_ENABLED=true` + token + service account | `backend/src/mcp/server/` |
| Read-only MCP endpoint (older) | Read-only tools for a signed-in user's projects/jobs, behind the normal SINA JWT | always on, JWT required | `backend/src/mcp/router.ts` |

Library: the official TypeScript SDK `@modelcontextprotocol/sdk` **1.32.3, MIT licence** (npm metadata checked 2026-12-19). No other MCP code was copied.

---

## 1. MCP client (external tools for SINA's agents)

### How it works
1. At the first game job after start-up, SINA connects to every configured server (stdio child process or Streamable HTTP), lists its tools and keeps only the tools named in that server's `allowTools`.
2. Each allowed tool is offered to the agent model next to SINA's own `engine_*` tools, named `mcp__<server>__<tool>` on the wire (logical name `mcp.<server>.<tool>` in the job's agent log).
3. When the model calls one, SINA checks the call budget, validates the arguments against the tool's JSON Schema, calls the server with a timeout, cuts the output to the size cap and hands it back marked `untrusted: true`.

If MCP is off, a server fails to connect, or nothing is allowlisted, the game builder works exactly as before.

### Guards
| Guard | Default | Setting |
|---|---|---|
| Off unless enabled | off | `MCP_ENABLED=true` |
| Servers only from admin config (never from prompts or the API) | — | `MCP_SERVERS_JSON` or `MCP_SERVERS_FILE` |
| Explicit per-server tool allowlist (required; no wildcard) | — | `allowTools: [...]` |
| Argument validation (JSON Schema, Ajv) before any call | always | — |
| Per-call timeout | 15 s | `MCP_TOOL_TIMEOUT_MS`, per server `timeoutMs` |
| Output size cap | 8,000 bytes | `MCP_MAX_OUTPUT_BYTES`, per server `maxOutputBytes` |
| Calls per job, all servers | 12 | `MCP_MAX_CALLS_PER_JOB` |
| Calls per job, one server | 10 | `MCP_MAX_CALLS_PER_SERVER`, per server `maxCallsPerJob` |
| Tools offered at once | 16 | `MCP_MAX_TOOLS` |
| SSRF guard for HTTP servers | https only; private, loopback, link-local (incl. 169.254.169.254), CGNAT, multicast and reserved addresses blocked; no redirects | per server `allowPrivateNetwork: true` (only for a server you run yourself) |
| stdio children get a minimal environment | only PATH, HOME, LANG, TZ, NODE_ENV + the server's own `env` | per server `env` |
| No secrets in logs | logs show server, tool, ok, ms and bytes only; never arguments, outputs, headers or env values; the child's stderr is discarded | — |
| Tool descriptions/outputs are third-party text | labelled "untrusted", descriptions capped at 400 chars; the system prompt tells the model to treat output as data, not instructions | — |

Known limit: the SSRF guard resolves the host before each request, and `fetch` resolves it again, so a DNS-rebinding host could in theory swap addresses between the two lookups. Only admins add servers, so only add servers you trust.

### Config format
`MCP_SERVERS_JSON` is a JSON array (or `{"servers": [...]}`), max 16 servers. Secrets are never written inline: write `${ENV_NAME}` and create that env var separately.

```json
[
  {
    "name": "docs",
    "transport": "http",
    "url": "https://mcp.example.com/mcp",
    "headers": { "Authorization": "Bearer ${DOCS_MCP_TOKEN}" },
    "allowTools": ["search"],
    "timeoutMs": 10000,
    "maxCallsPerJob": 4
  },
  {
    "name": "localfs",
    "transport": "stdio",
    "command": "node",
    "args": ["/opt/mcp/my-server.js"],
    "env": { "MY_SERVER_KEY": "${MY_SERVER_KEY}" },
    "allowTools": ["read_note"]
  }
]
```

Fields: `name` (`a-z0-9_`, starts with a letter, ≤24 chars), `transport` (`stdio` | `http`), `command`/`args`/`env`/`cwd` (stdio), `url`/`headers`/`allowPrivateNetwork` (http), `allowTools` (required), `timeoutMs`, `maxOutputBytes`, `maxCallsPerJob`. Unknown fields make the server invalid; an invalid server is skipped and the reason (without its values) shows in the admin status.

Admin status: `GET /api/v1/mcp/external` with an admin JWT → servers, connected yes/no, allowed tools, config errors.

### Owner steps (client)
1. Pick an MCP server you trust and that is free to use. Note the exact tool names you want the agent to have.
2. If it needs a token, create a Render env var for it (e.g. `DOCS_MCP_TOKEN`), as a secret.
3. In Render → Environment add `MCP_ENABLED=true` and `MCP_SERVERS_JSON` (as above, with `${...}` references only).
4. Redeploy, then open `GET /api/v1/mcp/external` as an admin to confirm `connected: true` and the tool list.
5. To turn it off: `MCP_ENABLED=false` (kill switch; no redeploy of code needed).

stdio servers run inside the SINA container: the command must exist in the Docker image. On Render free, prefer HTTP servers.

---

### Built-in presets (`MCP_PRESETS`)

Instead of writing JSON, the admin can switch on a known server by name (still needs `MCP_ENABLED=true`):

| Preset | Server | Key | Tools allowed | Budget |
|---|---|---|---|---|
| `taaft` | There's An AI For That public catalogue, `https://theresanaiforthat.com/mcp/` (Streamable HTTP) | none | `search_tools`, `get_tool`, `search_models`, `get_model`, `search_mcps`, `get_mcp`, `search_tasks` | 3 calls per job |

`MCP_PRESETS=taaft` gives agent loops the read-only `mcp__taaft__*` tools. TAAFT only *lists*
tools; it never runs them. Its public quota is per server IP: 30 calls/minute and 100/day,
shared with the AI tool finder below. A server of the same name in `MCP_SERVERS_JSON` wins over the preset.
Do not use TAAFT results to sign in to, scrape or automate a listed product; each product has its own terms.

### AI tool finder (`AI_TOOL_FINDER_ENABLED=true`)

`GET /api/v1/ai-tools/find?task=…&kind=tools|models|mcps&type=apis&limit=8` (signed-in users,
6/min per user) and the read-only SINA MCP tool `sina_find_ai_tool` search the same catalogue
through `backend/src/aiTools/TaaftClient.ts`: it caches answers for 12 h and keeps itself below
TAAFT's quota (`TAAFT_MAX_PER_MINUTE=20`, `TAAFT_DAILY_BUDGET=80`; HTTP 429 `Retry-After` is honoured).
Results keep TAAFT's own URLs exactly. `GET /api/v1/ai-tools/status` shows whether it is on and today's usage.

## 2. Studio MCP server (SINA as an MCP server)

Endpoint: `POST /api/v1/studio-mcp` — MCP Streamable HTTP, stateless, JSON responses. `GET`/`DELETE` answer 405.

Tools:
| Tool | Input | Does |
|---|---|---|
| `website_build` | `prompt` (8–4000), `language?` en/fa/auto | starts a website builder v2 job |
| `game_build` | `prompt` (3–2000), `genre?` auto or one of the live genres, `language?` | starts a Godot game job |
| `image` | `prompt` (3–1000), `size?` | starts an image job on the free image pool |
| `tts` | `text` (1–2000), `language?` fa/en/es | starts a text-to-speech job |
| `job_status` | `jobId` | status, progress, public result URL (data: URLs are not returned) |

Security:
- Off unless `SINA_MCP_SERVER_ENABLED=true`; it also refuses to start without `SINA_MCP_SERVER_TOKEN` (≥32 chars) and `SINA_MCP_SERVER_USER_ID`.
- Every request needs `Authorization: Bearer <SINA_MCP_SERVER_TOKEN>` (constant-time compare); anything else answers 401 (also while the server is switched off; the right token while it is off answers 404). Rate limit 30 requests/min per IP (`SINA_MCP_SERVER_RATE_LIMIT`).
- Jobs are created for the service account through the normal orchestrator: validation, credits, Plus gate and refunds all apply. `job_status` only shows that account's jobs (another account's job id answers "not found").

### Owner steps (server)
1. Create (or pick) the SINA account that external agents will act as. Copy its user id (24 hex characters, from MongoDB Atlas → `users` collection `_id`).
2. Generate a token: `openssl rand -hex 32`.
3. Render → Environment: `SINA_MCP_SERVER_ENABLED=true`, `SINA_MCP_SERVER_TOKEN=<token>` (secret), `SINA_MCP_SERVER_USER_ID=<id>`. Redeploy.
4. In the external agent, add an MCP server of type "Streamable HTTP" with URL `https://<your-render-host>/api/v1/studio-mcp` and header `Authorization: Bearer <token>`.
5. Kill switch: `SINA_MCP_SERVER_ENABLED=false`. Rotate the token if it ever leaks.

---

## Tests
- `backend/tests/mcp-client.test.ts` — config, SSRF guard, real SDK round trips against `backend/tests/fixtures/mcp/mockServer.cjs` over stdio (child process) and Streamable HTTP: allowlist, schema validation, timeout, output cap, per-job and per-server budget, env isolation, SSRF refusal, and the agent-loop wiring.
- `backend/tests/mcp-studio-server.test.ts` — off by default, token gate, SDK client round trip, job creation, job_status scoping.

Not tested yet: a real third-party MCP server in production, and an external agent (e.g. Claude Desktop) talking to the deployed studio server.
