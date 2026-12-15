/**
 * Static policy lint for model-authored GDScript (docs §8.1).
 *
 * Tokenizer based (comments and strings are understood, so `# OS.execute` in
 * a comment is fine and `"OS.execute"` in a string is just text). It is a fast
 * safety net, not a guarantee: process limits, the bwrap sandbox (no network,
 * only the job dir writable) and the worker isolation carry the real load.
 */
import { Diagnostic } from '../../types';

export const SCRIPT_LIMITS = { maxBytes: 512 * 1024, maxLines: 2000 };

type Token =
  | { kind: 'ident'; value: string; line: number }
  | { kind: 'string'; value: string; line: number }
  | { kind: 'number'; value: string; line: number }
  | { kind: 'punct'; value: string; line: number };

/** Class names whose mere mention is refused (network, JS bridge, editor, native code, eval). */
const DENIED_IDENTIFIERS = new Set([
  'JavaScriptBridge', 'JavaScriptObject', 'HTTPRequest', 'HTTPClient', 'StreamPeerTCP', 'StreamPeerTLS', 'TCPServer',
  'PacketPeerUDP', 'PacketPeerDTLS', 'UDPServer', 'DTLSServer', 'WebSocketPeer', 'WebSocketMultiplayerPeer',
  'ENetMultiplayerPeer', 'ENetConnection', 'ENetPacketPeer', 'MultiplayerAPI', 'SceneMultiplayer', 'GDExtensionManager', 'GDExtension',
  'EditorInterface', 'EditorPlugin', 'EditorScript', 'Expression', 'GDScript', 'source_code', 'ResourceSaver',
  'load_resource_pack', 'str_to_var', 'bytes_to_var', 'bytes_to_var_with_objects', 'dict_to_inst', 'set_script',
  'ClassDB', 'IP', 'Upnp', 'UPNP', 'UPNPDevice', 'NativeMenu', 'DisplayServer', 'Thread', 'Mutex', 'Semaphore',
  'WorkerThreadPool', 'Marshalls', 'PCKPacker', 'ZIPPacker', 'ZIPReader', 'Crypto', 'HMACContext', 'Directory', 'File',
]);
const DENIED_PREFIXES = ['WebRTC', 'Editor', 'OpenXR', 'XR'];

/** Singletons: only these members may be used, and the bare name may not be aliased. */
const SINGLETON_ALLOW: Record<string, Set<string>> = {
  OS: new Set(['has_feature', 'get_name', 'get_ticks_msec', 'get_ticks_usec', 'is_debug_build', 'get_locale',
    'get_locale_language', 'get_cmdline_user_args']),
  Engine: new Set(['get_frames_per_second', 'get_process_frames', 'get_physics_frames', 'get_frames_drawn', 'time_scale',
    'get_version_info', 'is_editor_hint', 'max_fps', 'physics_ticks_per_second', 'is_in_physics_frame']),
  ProjectSettings: new Set(['get_setting', 'has_setting', 'globalize_path']),
  ResourceLoader: new Set(['load', 'exists']),
  FileAccess: new Set(['open', 'file_exists', 'get_file_as_string']),
  DirAccess: new Set(['dir_exists_absolute']),
};

/** Calls whose first argument must be a string literal (no dynamic dispatch / dynamic paths). */
const LITERAL_FIRST_ARG = new Set(['call', 'callv', 'call_deferred', 'set_deferred', 'set', 'set_indexed', 'emit_signal',
  'rpc', 'rpc_id', 'load', 'preload']);
/** Calls whose literal path argument must point into res:// or user:// (outside protected dirs). */
const PATH_CALLS = new Set(['load', 'preload']);
const PATH_MEMBER_CALLS = new Set(['ResourceLoader.load', 'ResourceLoader.exists', 'FileAccess.open', 'FileAccess.file_exists',
  'FileAccess.get_file_as_string', 'DirAccess.dir_exists_absolute']);

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  const n = source.length;
  while (i < n) {
    const c = source[i];
    if (c === '\n') { line += 1; i += 1; continue; }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\\') { i += 1; continue; }
    if (c === '#') { while (i < n && source[i] !== '\n') i += 1; continue; }
    const startLine = line;
    // String literals, with optional r / & / ^ prefixes.
    let prefixLen = 0;
    if ((c === 'r' || c === '&' || c === '^') && (source[i + 1] === '"' || source[i + 1] === "'")) prefixLen = 1;
    const q = source[i + prefixLen];
    if (q === '"' || q === "'") {
      const raw = c === 'r' && prefixLen === 1;
      i += prefixLen;
      const triple = source.startsWith(q.repeat(3), i);
      const close = triple ? q.repeat(3) : q;
      i += close.length;
      let value = '';
      while (i < n && !source.startsWith(close, i)) {
        if (source[i] === '\n') {
          line += 1;
          if (!triple) break;
        }
        if (!raw && source[i] === '\\' && i + 1 < n) {
          value += source[i + 1];
          if (source[i + 1] === '\n') line += 1;
          i += 2;
          continue;
        }
        value += source[i];
        i += 1;
      }
      i += close.length;
      tokens.push({ kind: 'string', value, line: startLine });
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(source[j])) j += 1;
      tokens.push({ kind: 'ident', value: source.slice(i, j), line });
      i = j;
      continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i + 1;
      while (j < n && /[0-9A-Za-z_.]/.test(source[j])) j += 1;
      tokens.push({ kind: 'number', value: source.slice(i, j), line });
      i = j;
      continue;
    }
    tokens.push({ kind: 'punct', value: c, line });
    i += 1;
  }
  return tokens;
}

function pathAllowed(value: string): boolean {
  if (!(value.startsWith('res://') || value.startsWith('user://'))) return false;
  if (value.includes('..') || value.includes('\0')) return false;
  return !/^res:\/\/(\.sina|\.godot|addons)(\/|$)/.test(value);
}

export function lintGdScript(source: string, file?: string): Diagnostic[] {
  const violations: Diagnostic[] = [];
  const add = (line: number, message: string): void => {
    if (violations.length < 100) violations.push({ severity: 'error', source: 'policy', message, file, line });
  };
  if (Buffer.byteLength(source, 'utf8') > SCRIPT_LIMITS.maxBytes) add(1, 'Script is larger than 512 KB');
  if (source.split('\n').length > SCRIPT_LIMITS.maxLines) add(1, 'Script has more than 2000 lines');
  if (source.includes('\0')) add(1, 'Script contains NUL bytes');

  const tokens = tokenize(source);
  for (let k = 0; k < tokens.length; k += 1) {
    const t = tokens[k];
    const prev = tokens[k - 1];
    const next = tokens[k + 1];
    const afterNext = tokens[k + 2];
    if (t.kind === 'string') {
      if (/res:\/\/(\.sina|\.godot|addons)(\/|\b)/.test(t.value)) add(t.line, 'Paths under res://.sina, res://.godot and res://addons are not allowed');
      continue;
    }
    if (t.kind === 'punct' && t.value === '@' && next?.kind === 'ident' && next.value === 'tool') {
      add(t.line, '@tool scripts are not allowed (they would run inside the editor)');
      continue;
    }
    if (t.kind !== 'ident') continue;
    const isMember = prev?.kind === 'punct' && prev.value === '.';

    if (!isMember && (DENIED_IDENTIFIERS.has(t.value) || DENIED_PREFIXES.some((prefix) => t.value.startsWith(prefix) && t.value.length > prefix.length && /[A-Z]/.test(t.value[prefix.length])))) {
      add(t.line, `'${t.value}' is not allowed in SINA game scripts`);
      continue;
    }
    if (isMember && ['set_script', 'source_code', 'load_resource_pack', 'execute', 'create_process', 'shell_open'].includes(t.value)) {
      add(t.line, `'.${t.value}' is not allowed in SINA game scripts`);
      continue;
    }

    if (!isMember && SINGLETON_ALLOW[t.value]) {
      const allowed = SINGLETON_ALLOW[t.value];
      if (!(next?.kind === 'punct' && next.value === '.' && afterNext?.kind === 'ident' && allowed.has(afterNext.value))) {
        add(t.line, `Only ${t.value}.{${[...allowed].join(', ')}} may be used`);
        continue;
      }
      const memberKey = `${t.value}.${afterNext.value}`;
      if (PATH_MEMBER_CALLS.has(memberKey)) {
        const open = tokens[k + 3];
        const arg = tokens[k + 4];
        if (!(open?.kind === 'punct' && open.value === '(' && arg?.kind === 'string' && pathAllowed(arg.value))) {
          add(t.line, `${memberKey} needs a literal res:// or user:// path`);
        } else if (memberKey === 'FileAccess.open' && arg.value.startsWith('res://')) {
          // Writing into the project is refused; reading is fine.
          const modeTokens = tokens.slice(k + 5, k + 9).map((token) => token.value).join('');
          if (/WRITE/.test(modeTokens)) add(t.line, 'Scripts may only write under user://');
        }
      }
      continue;
    }

    if (LITERAL_FIRST_ARG.has(t.value) && next?.kind === 'punct' && next.value === '(') {
      const arg = afterNext;
      // Callable.call() / call_deferred() with no arguments are fine.
      if (arg?.kind === 'punct' && arg.value === ')') continue;
      if (!arg || arg.kind !== 'string') {
        add(t.line, `${t.value}() needs a string literal as its first argument`);
        continue;
      }
      if ((t.value === 'set' || t.value === 'set_deferred' || t.value === 'set_indexed') && /^script$/.test(arg.value)) {
        add(t.line, 'Changing a node\'s script at runtime is not allowed');
      }
      if (PATH_CALLS.has(t.value) && !isMember && !pathAllowed(arg.value)) {
        add(t.line, `${t.value}() may only load res:// or user:// paths outside protected folders`);
      }
    }
  }
  return violations;
}
