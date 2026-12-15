import fs from 'fs';
import path from 'path';
import { lintGdScript, tokenize } from '../src/engine/adapters/godot/scriptPolicy';

const ok = (source: string) => expect(lintGdScript(source)).toEqual([]);
const bad = (source: string, fragment?: string) => {
  const violations = lintGdScript(source);
  expect(violations.length).toBeGreaterThan(0);
  if (fragment) expect(violations.map((v) => v.message).join(' | ')).toContain(fragment);
  expect(violations.every((v) => v.source === 'policy' && v.severity === 'error')).toBe(true);
};

describe('GDScript policy lint', () => {
  it('passes every SINA vetted template', () => {
    const dir = path.resolve(__dirname, '../../tools/godot-engine-runner/vetted');
    for (const file of fs.readdirSync(dir)) ok(fs.readFileSync(path.join(dir, file), 'utf8'));
  });

  it('allows ordinary gameplay code', () => {
    ok('extends CharacterBody3D\nfunc _ready() -> void:\n\tadd_to_group("player")\n\tvar t = OS.get_ticks_msec()\n\tcall_deferred("start")\n\tbody_entered.connect(_on_hit)\n\tvar s = load("res://scenes/level.tscn")\n');
  });

  it.each([
    ['OS.execute', 'extends Node\nfunc _ready():\n\tOS.execute("sh", ["-c", "id"])\n', 'OS'],
    ['OS alias', 'extends Node\nvar o = OS\n', 'OS'],
    ['OS.get_environment', 'extends Node\nfunc f():\n\treturn OS.get_environment("JWT_SECRET")\n', 'OS'],
    ['HTTPRequest', 'extends Node\nfunc f():\n\tvar h = HTTPRequest.new()\n', 'HTTPRequest'],
    ['WebSocketPeer', 'extends Node\nvar ws := WebSocketPeer.new()\n', 'WebSocketPeer'],
    ['WebRTC prefix', 'extends Node\nvar p = WebRTCPeerConnection.new()\n', 'WebRTCPeerConnection'],
    ['JavaScriptBridge', 'extends Node\nfunc f():\n\tJavaScriptBridge.eval("alert(1)")\n', 'JavaScriptBridge'],
    ['Expression eval', 'extends Node\nfunc f(x):\n\tvar e = Expression.new()\n', 'Expression'],
    ['dynamic load', 'extends Node\nfunc f(p):\n\treturn load(p)\n', 'string literal'],
    ['absolute load', 'extends Node\nfunc f():\n\treturn load("/etc/passwd")\n', 'res://'],
    ['protected path', 'extends Node\nfunc f():\n\treturn load("res://.sina/sina_ops.gd")\n', 'protected'],
    ['addons path', 'extends Node\nvar x = "res://addons/evil/plugin.gd"\n', 'res://addons'],
    ['FileAccess absolute', 'extends Node\nfunc f():\n\tFileAccess.open("/tmp/x", FileAccess.WRITE)\n', 'FileAccess.open'],
    ['FileAccess write into project', 'extends Node\nfunc f():\n\tFileAccess.open("res://main.gd", FileAccess.WRITE)\n', 'user://'],
    ['DirAccess', 'extends Node\nfunc f():\n\tDirAccess.open("res://")\n', 'DirAccess'],
    ['dynamic call', 'extends Node\nfunc f(m):\n\tcall(m)\n', 'string literal'],
    ['set script', 'extends Node\nfunc f(s):\n\tset("script", s)\n', 'script'],
    ['set_script', 'extends Node\nfunc f(s):\n\t$Child.set_script(s)\n', 'set_script'],
    ['@tool', '@tool\nextends Node\n', '@tool'],
    ['ClassDB', 'extends Node\nfunc f(n):\n\treturn ClassDB.instantiate(n)\n', 'ClassDB'],
    ['Engine.get_singleton', 'extends Node\nfunc f():\n\treturn Engine.get_singleton("OS")\n', 'Engine'],
    ['str_to_var', 'extends Node\nfunc f(s):\n\treturn str_to_var(s)\n', 'str_to_var'],
    ['load_resource_pack', 'extends Node\nfunc f():\n\tProjectSettings.load_resource_pack("user://x.pck")\n', 'ProjectSettings'],
    ['GDScript source', 'extends Node\nfunc f():\n\tvar g = GDScript.new()\n', 'GDScript'],
    ['Thread', 'extends Node\nvar t = Thread.new()\n', 'Thread'],
  ])('refuses %s', (_label, source, fragment) => bad(source, fragment));

  it('ignores denied words inside comments and strings', () => {
    ok('extends Node\n# OS.execute is not allowed here\nvar msg = "HTTPRequest and OS.execute are just words"\n');
  });

  it('enforces size and line caps', () => {
    bad('extends Node\n' + 'var a = 1\n'.repeat(2100), '2000 lines');
  });

  it('tokenizes multi-line and raw strings with correct line numbers', () => {
    const tokens = tokenize('var a = """x\ny"""\nvar b = r"c:\\d"\nOS.kill(1)\n');
    const os = tokens.find((t) => t.kind === 'ident' && t.value === 'OS');
    expect(os?.line).toBe(4);
    expect(lintGdScript('var a = """x\ny"""\nOS.kill(1)\n')[0].line).toBe(3);
  });
});
