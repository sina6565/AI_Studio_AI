/**
 * Built-in MCP server presets the admin can switch on by name instead of
 * writing JSON. Every preset is OFF unless MCP_ENABLED=true AND its name is in
 * MCP_PRESETS (comma separated). A server of the same name in MCP_SERVERS_JSON
 * wins over the preset.
 *
 * taaft: There's An AI For That public catalogue (https://theresanaiforthat.com/mcp/),
 * Streamable HTTP, no key. Read-only search of AI tools, models, MCP servers and
 * tasks; it does not run any tool. Public quota (per server IP): 30 tool calls
 * per minute and 100 per day, shared across tools — so the per-job budget is small.
 */
import type { McpServerConfig } from './config';

export const MCP_PRESETS: Record<string, McpServerConfig> = {
  taaft: {
    name: 'taaft',
    transport: 'http',
    url: 'https://theresanaiforthat.com/mcp/',
    allowTools: ['search_tools', 'get_tool', 'search_models', 'get_model', 'search_mcps', 'get_mcp', 'search_tasks'],
    timeoutMs: 15000,
    maxOutputBytes: 8000,
    maxCallsPerJob: 3,
  },
};

export const MCP_PRESET_NAMES = Object.keys(MCP_PRESETS);

/** Preset servers named in MCP_PRESETS; unknown names are reported, never guessed. */
export function presetServers(value: string | undefined): { servers: McpServerConfig[]; errors: string[] } {
  const servers: McpServerConfig[] = [];
  const errors: string[] = [];
  const names = String(value || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  for (const name of [...new Set(names)]) {
    const preset = MCP_PRESETS[name];
    if (!preset) { errors.push(`unknown MCP preset "${name.slice(0, 24)}" (known: ${MCP_PRESET_NAMES.join(', ')})`); continue; }
    servers.push({ ...preset, allowTools: [...preset.allowTools] } as McpServerConfig);
  }
  return { servers, errors };
}
