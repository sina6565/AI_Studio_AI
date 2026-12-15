import fs from 'fs';
import os from 'os';
import path from 'path';
import { ProjectWorkspace, PROJECT_QUOTA } from '../src/engine/workspace/ProjectWorkspace';
import { getProjectSetting, isAllowedSetting, setProjectSetting } from '../src/engine/adapters/godot/projectFile';
import { loadEngineConfig, godotWebReady } from '../src/engine/config';
import { renderGamePage } from '../src/engine/adapters/godot/webPage';

describe('ProjectWorkspace', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sina-ws-'));
  const ws = new ProjectWorkspace(root, 'user-1', 'proj-1');
  beforeAll(() => {
    ws.ensureDirs();
    fs.writeFileSync(path.join(ws.projectDir, 'project.godot'), 'config_version=5\n');
  });

  it('confines ids and paths to the work root', () => {
    expect(() => new ProjectWorkspace(root, '../x', 'p')).toThrow();
    expect(() => new ProjectWorkspace(root, 'u', '..')).toThrow();
    expect(() => ws.resolveRes('res://../../etc/passwd')).toThrow(/\.\./);
    expect(() => ws.resolveRes('/etc/passwd')).toThrow();
    expect(ws.resolveRes('res://scenes/a.tscn')).toBe(path.join(ws.projectDir, 'scenes', 'a.tscn'));
  });

  it('refuses agent writes to protected paths and native code', () => {
    for (const p of ['res://project.godot', 'res://.sina/x.gd', 'res://.godot/x.gd', 'res://addons/a/b.gd', 'res://export_presets.cfg']) {
      expect(() => ws.writeText(p, 'x')).toThrow();
    }
    for (const p of ['res://lib.so', 'res://x.gdextension', 'res://x.cs', 'res://a.dll']) expect(() => ws.writeText(p, 'x')).toThrow(/not allowed/);
    ws.writeText('res://scripts/ok.gd', 'extends Node\n');
    expect(ws.listFiles().map((f) => f.res)).toContain('res://scripts/ok.gd');
  });

  it('tracks untrusted (non-template) scripts by content hash', () => {
    const meta = ws.readMeta();
    expect(ws.untrustedScripts()).toContain('res://scripts/ok.gd');
    meta.trustedScripts['res://scripts/ok.gd'] = require('crypto').createHash('sha256').update('extends Node\n').digest('hex');
    ws.writeMeta(meta);
    expect(ws.untrustedScripts()).not.toContain('res://scripts/ok.gd');
    fs.appendFileSync(ws.resolveRes('res://scripts/ok.gd'), '# edited\n');
    expect(ws.untrustedScripts()).toContain('res://scripts/ok.gd');
  });

  it('enforces the project size quota', () => {
    expect(() => ws.checkQuota(PROJECT_QUOTA.maxBytes + 1, true)).toThrow(/quota/);
  });
});

describe('project.godot editing', () => {
  const base = 'config_version=5\n\n[application]\n\nconfig/name="Old"\nrun/main_scene="res://scenes/main.tscn"\n\n[rendering]\n\nrenderer/rendering_method="gl_compatibility"\n';
  it('replaces, inserts and appends sections', () => {
    let text = setProjectSetting(base, 'application/config/name', 'New "Game"');
    expect(getProjectSetting(text, 'application/config/name')).toBe('New "Game"');
    text = setProjectSetting(text, 'physics/3d/default_gravity', 12.5);
    expect(text).toContain('[physics]');
    expect(getProjectSetting(text, 'physics/3d/default_gravity')).toBe('12.5');
    expect(getProjectSetting(text, 'rendering/renderer/rendering_method')).toBe('gl_compatibility');
  });
  it('only allows listed settings', () => {
    expect(isAllowedSetting('application/config/name')).toBe(true);
    expect(isAllowedSetting('editor_plugins/enabled')).toBe(false);
    expect(isAllowedSetting('autoload/Evil')).toBe(false);
  });
});

describe('engine config + web page', () => {
  it('is not web-ready without a Godot binary', () => {
    const cfg = loadEngineConfig({ GODOT_BIN: '/nonexistent/godot', GODOT_HOME: '/nonexistent' } as any);
    expect(cfg.godotBin).toBeNull();
    expect(cfg.allowModelScripts).toBe(false);
    expect(cfg.exportMode).toBe('pack');
    expect(godotWebReady(cfg)).toBe(false);
  });
  it('renders a page with no inline script and escaped title', () => {
    const html = renderGamePage({ title: '<b>Run</b>', language: 'fa', pckSize: 10, wasmSize: 20 });
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('&lt;b&gt;Run&lt;/b&gt;');
    expect(html).not.toMatch(/<script>(?!<\/script>)/);
    expect(html).toContain('<script id="sina-config" type="application/json">');
    expect(html).toContain('"godot.wasm":20');
  });
});
