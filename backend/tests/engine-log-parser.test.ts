import { excerpt, hasErrors, parseGodotLog } from '../src/engine/adapters/godot/logParser';

// Captured from real Godot 4.7.2-stable headless runs (linux, 2026-12-09).
const PARSE_ERROR = `Godot Engine v4.7.2.stable.official.ed1daf0bf - https://godotengine.org

SCRIPT ERROR: Parse Error: Expected an expression after "=".
          at: GDScript::reload (res://scripts/bad.gd:4)
ERROR: Failed to load script "res://scripts/bad.gd" with error "Parse error".
   at: load (modules/gdscript/gdscript_resource_format.cpp:46)
`;
const RUNTIME_ERROR = `Godot Engine v4.7.2.stable.official.ed1daf0bf - https://godotengine.org

SCRIPT ERROR: Invalid call. Nonexistent function 'explode' in base 'Nil'.
          at: _ready (res://scripts/rt.gd:4)
          GDScript backtrace (most recent call first):
              [0] _ready (res://scripts/rt.gd:4)
`;
const SHUTDOWN_NOISE = `\u001b[1;31mERROR:\u001b[0m 2 RID allocations of type 'N5GodotXX' were leaked at exit.
ERROR: 1 resources still in use at exit (run with --verbose for details).
   at: clear (core/io/resource.cpp:810)
WARNING: ObjectDB instances leaked at exit (run with --verbose for details).
   at: cleanup (core/object/object.cpp:2580)
`;

describe('Godot log parser', () => {
  it('turns a parse error into a file/line diagnostic', () => {
    const d = parseGodotLog(PARSE_ERROR);
    expect(d[0]).toMatchObject({ severity: 'error', file: 'res://scripts/bad.gd', line: 4, source: 'engine' });
    expect(d[0].message).toContain('Parse Error');
    expect(hasErrors(d)).toBe(true);
  });

  it('catches a runtime error even though Godot exits 0', () => {
    const d = parseGodotLog(RUNTIME_ERROR);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ severity: 'error', file: 'res://scripts/rt.gd', line: 4 });
    expect(d[0].message).toContain('Nonexistent function');
  });

  it('classifies shutdown leak noise as info, not error', () => {
    const d = parseGodotLog(SHUTDOWN_NOISE);
    expect(hasErrors(d)).toBe(false);
    expect(d.filter((x) => x.severity === 'info')).toHaveLength(2);
    expect(d.filter((x) => x.severity === 'warning')).toHaveLength(1);
  });

  it('keeps clean output free of diagnostics', () => {
    expect(parseGodotLog('Godot Engine v4.7.2.stable.official\n\nSINA_GAME_READY total=8\n')).toEqual([]);
  });

  it('caps excerpts at head + tail', () => {
    const long = 'a'.repeat(5000) + 'MIDDLE' + 'b'.repeat(20000);
    const out = excerpt(long);
    expect(out.length).toBeLessThan(17000);
    expect(out).toContain('truncated');
    expect(out).not.toContain('MIDDLE');
  });
});
