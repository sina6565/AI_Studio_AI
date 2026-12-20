/**
 * Minimal editor for project.godot (Godot ConfigFile text format).
 * Only allowlisted keys can be written (docs §6 engine.project_settings_set).
 */

export const ALLOWED_SETTING_KEYS: RegExp[] = [
  /^application\/config\/name$/,
  /^application\/config\/description$/,
  /^application\/run\/main_scene$/,
  /^display\/window\/size\/(viewport_width|viewport_height)$/,
  /^display\/window\/stretch\/(mode|aspect)$/,
  /^physics\/3d\/default_gravity$/,
  /^physics\/2d\/default_gravity$/,
  /^rendering\/environment\/defaults\/default_clear_color$/,
  // Pro 3D look (web Compatibility renderer): 3D MSAA and directional shadow quality.
  /^rendering\/anti_aliasing\/quality\/msaa_3d$/,
  /^rendering\/lights_and_shadows\/directional_shadow\/(size|soft_shadow_filter_quality)$/,
];

export function isAllowedSetting(key: string): boolean {
  return ALLOWED_SETTING_KEYS.some((pattern) => pattern.test(key));
}

function encode(value: string | number | boolean): string {
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : String(value);
  const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ');
  return `"${escaped}"`;
}

/** Set `section/key` (first path segment is the section) and return the new text. */
export function setProjectSetting(text: string, fullKey: string, value: string | number | boolean): string {
  const slash = fullKey.indexOf('/');
  const section = fullKey.slice(0, slash);
  const key = fullKey.slice(slash + 1);
  const lines = text.split('\n');
  const line = `${key}=${encode(value)}`;
  let sectionStart = -1;
  let sectionEnd = lines.length;
  for (let i = 0; i < lines.length; i += 1) {
    const header = lines[i].match(/^\[([^\]]+)\]\s*$/);
    if (!header) continue;
    if (sectionStart >= 0) { sectionEnd = i; break; }
    if (header[1] === section) sectionStart = i;
  }
  if (sectionStart < 0) {
    const trimmed = text.replace(/\s*$/, '');
    return `${trimmed}\n\n[${section}]\n\n${line}\n`;
  }
  for (let i = sectionStart + 1; i < sectionEnd; i += 1) {
    if (lines[i].startsWith(`${key}=`)) {
      lines[i] = line;
      return lines.join('\n');
    }
  }
  let insertAt = sectionEnd;
  while (insertAt > sectionStart + 1 && lines[insertAt - 1].trim() === '') insertAt -= 1;
  lines.splice(insertAt, 0, line);
  return lines.join('\n');
}

export function getProjectSetting(text: string, fullKey: string): string | undefined {
  const slash = fullKey.indexOf('/');
  const section = fullKey.slice(0, slash);
  const key = fullKey.slice(slash + 1);
  let current = '';
  for (const raw of text.split('\n')) {
    const header = raw.match(/^\[([^\]]+)\]\s*$/);
    if (header) { current = header[1]; continue; }
    if (current === section && raw.startsWith(`${key}=`)) {
      const value = raw.slice(key.length + 1).trim();
      return value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\') : value;
    }
  }
  return undefined;
}
