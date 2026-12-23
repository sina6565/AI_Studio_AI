/**
 * The HTML page around a Godot web build. SINA-authored: no inline script
 * (config travels in a JSON data block), so it runs under a strict CSP.
 * Engine files (godot.js / godot.wasm / worklets) are shared across games and
 * served from GODOT_WEB_DIR; each game only owns index.html + index.pck.
 */

export const SHARED_ENGINE_FILES = [
  'godot.js', 'godot.wasm', 'godot.audio.worklet.js', 'godot.audio.position.worklet.js',
] as const;
export const SHARED_RUNNER_WEB_FILES = ['sina-boot.js', 'sina-game.css'] as const;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] as string));
}

export interface GamePageOptions {
  title: string;
  subtitle?: string;
  language?: 'en' | 'fa';
  pckSize: number;
  wasmSize: number;
  controlsHint?: string;
}

export function renderGamePage(options: GamePageOptions): string {
  const lang = options.language === 'fa' ? 'fa' : 'en';
  const dir = lang === 'fa' ? 'rtl' : 'ltr';
  const config = {
    executable: 'godot',
    mainPack: 'index.pck',
    fileSizes: { 'index.pck': options.pckSize, 'godot.wasm': options.wasmSize },
  };
  // JSON inside <script type="application/json">: escape "<" so it can never close the tag.
  const json = JSON.stringify(config).replace(/</g, '\\u003c');
  const hint = options.controlsHint || (lang === 'fa'
    ? 'حرکت: کلیدهای جهت یا WASD — پرش: Space — موبایل: بکشید'
    : 'Move: arrow keys / WASD · Jump: Space · Mobile: drag');
  return `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no">
<title>${escapeHtml(options.title)}</title>
<link rel="stylesheet" href="sina-game.css">
</head>
<body>
<header id="sina-bar"><h1>${escapeHtml(options.title)}</h1><p>${escapeHtml(options.subtitle && options.controlsHint ? `${options.subtitle} — ${hint}` : options.subtitle || hint)}</p></header>
<canvas id="canvas" tabindex="0">HTML5 canvas appears to be unsupported in the current browser.</canvas>
<div id="sina-overlay"><div id="sina-track"><div id="sina-progress"></div></div><div id="sina-status">Loading…</div></div>
<script id="sina-config" type="application/json">${json}</script>
<script src="godot.js"></script>
<script src="sina-boot.js"></script>
</body>
</html>
`;
}

/** export_presets.cfg for the official editor exporter (ENGINE_EXPORT_MODE=editor). */
export function renderExportPresets(templateZip: string, exportPath: string): string {
  const q = (value: string): string => value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `[preset.0]

name="Web"
platform="Web"
runnable=true
export_filter="all_resources"
include_filter="fonts/*.txt,sina_assets.json,assets3d/*"
exclude_filter=".sina/*"
export_path="${q(exportPath)}"

[preset.0.options]

custom_template/debug=""
custom_template/release="${q(templateZip)}"
variant/extensions_support=false
variant/thread_support=false
vram_texture_compression/for_desktop=true
vram_texture_compression/for_mobile=false
html/export_icon=false
html/canvas_resize_policy=2
progressive_web_app/enabled=false
`;
}
