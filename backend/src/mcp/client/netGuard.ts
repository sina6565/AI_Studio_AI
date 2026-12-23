/**
 * SSRF guard for HTTP MCP servers.
 *
 * Before every request the target host is resolved and each address is checked:
 * loopback, private (RFC 1918 / ULA), link-local (incl. cloud metadata
 * 169.254.169.254), CGNAT, multicast, unspecified and other reserved ranges are
 * refused unless the admin set allowPrivateNetwork for that server. Only https
 * is allowed (http only with allowPrivateNetwork, for a local dev server).
 * Redirects are not followed (a redirect could point inside the network).
 *
 * Residual risk (documented in docs/MCP.md): fetch resolves the name again
 * after this check, so a DNS-rebinding host could still swap addresses between
 * the two lookups. Only admins configure servers, which keeps that risk small.
 */
import dns from 'dns/promises';
import net from 'net';

export class McpNetworkError extends Error {
  readonly code = 'MCP_SSRF_BLOCKED';
  constructor(message: string) { super(message); this.name = 'McpNetworkError'; }
}

function ipv4ToInt(ip: string): number {
  return ip.split('.').reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

const V4_BLOCKED: Array<[string, number]> = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
];

function v4Blocked(ip: string): boolean {
  const value = ipv4ToInt(ip);
  return V4_BLOCKED.some(([base, bits]) => {
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (value & mask) === (ipv4ToInt(base) & mask);
  });
}

/** True when the address is not a public unicast address. */
export function isPrivateAddress(address: string): boolean {
  const ip = address.replace(/^\[|\]$/g, '').split('%')[0];
  if (net.isIPv4(ip)) return v4Blocked(ip);
  if (!net.isIPv6(ip)) return true;
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  // IPv4-mapped / translated forms: check the embedded IPv4 address.
  const mapped = lower.match(/^(?:::ffff:(?:0:)?|::|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return v4Blocked(mapped[1]);
  const hexMapped = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hexMapped) {
    const hi = parseInt(hexMapped[1], 16);
    const lo = parseInt(hexMapped[2], 16);
    return v4Blocked(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  const first = parseInt(lower.split(':')[0] || '0', 16);
  if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((first & 0xffc0) === 0xfec0) return true; // fec0::/10 site-local (deprecated)
  if ((first & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  if (lower.startsWith('2001:db8:') || lower.startsWith('2001:0db8:')) return true; // documentation
  return false;
}

export type Lookup = (host: string) => Promise<string[]>;
const defaultLookup: Lookup = async (host) => (await dns.lookup(host, { all: true, verbatim: true })).map((r) => r.address);

/** Throws McpNetworkError when the URL may not be reached. */
export async function assertPublicUrl(rawUrl: string | URL, allowPrivateNetwork: boolean, lookup: Lookup = defaultLookup): Promise<void> {
  let url: URL;
  try { url = new URL(String(rawUrl)); } catch { throw new McpNetworkError('MCP server URL is invalid'); }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && allowPrivateNetwork)) {
    throw new McpNetworkError('MCP server URL must use https');
  }
  if (url.username || url.password) throw new McpNetworkError('MCP server URL must not contain credentials');
  if (allowPrivateNetwork) return;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (/^localhost$/i.test(host) || /\.localhost$/i.test(host) || /\.(internal|local)$/i.test(host)) {
    throw new McpNetworkError(`MCP server host ${host} is not public`);
  }
  const addresses = net.isIP(host) ? [host] : await lookup(host).catch(() => { throw new McpNetworkError(`MCP server host ${host} does not resolve`); });
  if (!addresses.length) throw new McpNetworkError(`MCP server host ${host} does not resolve`);
  if (addresses.some(isPrivateAddress)) throw new McpNetworkError(`MCP server host ${host} resolves to a private or reserved address`);
}

/** fetch wrapper used by the Streamable HTTP transport: checks every request, never follows redirects. */
export function guardedFetch(allowPrivateNetwork: boolean, lookup: Lookup = defaultLookup, inner: typeof fetch = fetch): typeof fetch {
  return (async (input: any, init?: RequestInit) => {
    const target = typeof input === 'string' || input instanceof URL ? input : input?.url;
    await assertPublicUrl(target, allowPrivateNetwork, lookup);
    const response = await inner(input, { ...(init || {}), redirect: 'manual' });
    if (response.status >= 300 && response.status < 400) {
      throw new McpNetworkError('MCP server answered with a redirect; redirects are not followed');
    }
    return response;
  }) as typeof fetch;
}
