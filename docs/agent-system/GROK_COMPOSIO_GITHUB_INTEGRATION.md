# Grok + Composio + GitHub Integration

## Status

- Composio's upstream skill is installed and pinned in `skills-lock.json`.
- GitHub Actions installation run: `46635598362` — success.
- The installation exists only on branch `chore/install-composio-skill`; `main` is unchanged.
- This installation adds agent guidance files. It does **not** install the Composio SDK, create a Composio project, authorize GitHub, or grant Grok repository access.
- SINA's current `SkillRegistry` is in-memory and metadata-only. It does not load or execute files from `.agents/skills` or `agent/skills`. Treat the installed skill as guidance for compatible coding agents, not as an activated SINA runtime feature.

## Recommended architecture

Use SINA's existing authenticated user identity and backend as the control plane:

1. The owner creates a Composio **Platform** project and supplies its project API key to the backend secret manager as `COMPOSIO_API_KEY`.
2. The backend creates one Composio session per authenticated SINA user, with the GitHub toolkit enabled and MCP transport enabled only if the selected Grok runtime supports it.
3. The owner authorizes the GitHub account through Composio's returned Connect Link. Do not implement a custom GitHub OAuth flow.
4. Grok is called through the xAI API from a server-side runtime using `XAI_API_KEY`. Never expose either key to the browser or commit it.
5. Repository write operations must pass through a SINA approval boundary. A model's request to edit, commit, push, open a PR, merge, or release is not itself approval.

xAI documents both custom function calling and remote MCP in its Responses API. Remote MCP can connect to Composio's hosted session endpoint, but xAI currently documents that `require_approval` and `connector_id` are not supported in the OpenAI-compatible Responses API. Therefore, do not rely on xAI remote MCP alone as the approval mechanism for write access. Use a SINA-side execution wrapper that validates the requested operation and requires an explicit owner approval before invoking write tools.

## Credential and permission setup

Add secrets only in the deployment platform's encrypted environment/secrets manager:

- `COMPOSIO_API_KEY`: project-scoped Composio Platform key. Grant only Session management and Session tool execution permissions required by the integration.
- `XAI_API_KEY`: xAI API key for server-side Grok requests.

Never put these values in GitHub files, issue comments, prompts, browser storage, logs, or this document. Do not paste them into ChatGPT.

For GitHub authorization, connect only the intended GitHub account and restrict the GitHub App installation to `sina6565/AI_Studio_AI` where GitHub offers repository selection. Start with repository contents read/write and pull-request read/write. Do not grant organization administration, repository administration, Actions administration, secrets administration, or access to unrelated repositories.

## Execution policy

- Default mode: read-only repository inspection.
- Allowed after owner approval: create/update files on a dedicated feature branch, create commits, push that branch, and open a pull request.
- Never automatically write to `main`, force-push, delete branches, close/merge PRs, change repository settings, modify secrets, or publish releases.
- Run the relevant CI checks and report their actual results before proposing a merge.
- Keep an audit record containing the SINA user ID, task/correlation ID, repository, branch, tool name, approval decision, commit SHA, and result. Do not log credentials or full secret-bearing request headers.

## Required implementation work before claiming the integration is live

1. Inspect and extend the existing backend identity/authentication path; do not create a second user identity system.
2. Add `@composio/core` at a version supporting hosted MCP sessions (currently documented minimum: `0.19.1`) only if the implementation uses the SDK MCP path.
3. Add a server-side Composio session service that binds sessions to the authenticated SINA user ID, stores/reuses session IDs, returns Connect Links, and never sends Composio headers to the browser.
4. Add the xAI Responses API adapter using `XAI_API_KEY`, with timeouts, cancellation, bounded tool loops, structured error handling, and redacted logs.
5. Implement the SINA approval gate for every GitHub mutation. If the runtime cannot pause and resume safely for approval, keep the integration read-only.
6. Discover the actual GitHub toolkit/tool slugs at runtime; do not hard-code guessed tool names. Verify a read-only repository call first, then a controlled write to a temporary feature branch only after explicit owner approval.
7. Add unit tests for user/session isolation, missing secrets, denied writes, approval-required writes, branch restrictions, error redaction, and tool-loop limits. Run backend type-check, lint, tests, and build.

## Safe first live test

After secrets and GitHub authorization are configured, the first test should only read the repository identity and the current branch. A later write test should create a harmless test file on a dedicated branch, verify the commit SHA, and leave the file/branch untouched until the owner decides what to do next.

## Canonical documentation

- xAI Remote MCP: https://docs.x.ai/developers/tools/remote-mcp
- xAI Function Calling: https://docs.x.ai/developers/tools/function-calling
- Composio sessions via MCP: https://docs.composio.dev/docs/sessions-via-mcp
- Composio create/reuse sessions: https://docs.composio.dev/docs/sessions/create-and-reuse
- Composio executing session tools: https://docs.composio.dev/docs/sessions/executing-tools

## Completion definition

The integration is live only after the backend has created a user-scoped Composio session, the owner has authorized the intended GitHub account, Grok has successfully completed a read-only repository call through the intended runtime, and an approval-gated test write has succeeded on a non-main branch. Installing this skill alone does not satisfy that definition.
