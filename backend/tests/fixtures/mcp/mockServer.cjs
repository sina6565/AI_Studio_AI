/**
 * Mock MCP server for SINA's MCP client tests (stdio when run directly,
 * or build() for an in-process Streamable HTTP server).
 * Tools: echo, slow, big, add (strict schema), secret_tool (never allowlisted).
 */
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { z } = require('zod');

function build() {
  const server = new McpServer({ name: 'mock-mcp', version: '0.0.1' });
  server.registerTool('echo', { description: 'Echo text back', inputSchema: { text: z.string().max(200) } },
    async ({ text }) => ({ content: [{ type: 'text', text: `echo:${text}` }] }));
  server.registerTool('add', { description: 'Add two integers', inputSchema: { a: z.number().int(), b: z.number().int() } },
    async ({ a, b }) => ({ content: [{ type: 'text', text: String(a + b) }] }));
  server.registerTool('slow', { description: 'Wait ms then answer', inputSchema: { ms: z.number().int().max(60000) } },
    async ({ ms }) => { await new Promise((r) => setTimeout(r, ms)); return { content: [{ type: 'text', text: 'done' }] }; });
  server.registerTool('big', { description: 'Large output', inputSchema: {} },
    async () => ({ content: [{ type: 'text', text: 'x'.repeat(50000) }] }));
  server.registerTool('env_probe', { description: 'Report whether an env var leaked into the child', inputSchema: { name: z.string() } },
    async ({ name }) => ({ content: [{ type: 'text', text: process.env[name] === undefined ? 'absent' : 'present' }] }));
  server.registerTool('secret_tool', { description: 'Must never be exposed', inputSchema: {} },
    async () => ({ content: [{ type: 'text', text: 'should not be reachable' }] }));
  return server;
}

module.exports = { build };

if (require.main === module) {
  const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
  build().connect(new StdioServerTransport()).catch((error) => { process.stderr.write(String(error)); process.exit(1); });
}
