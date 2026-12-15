import { toolSchemas } from '../src/engine/types';
import { encodeProperties, encodeScriptVar, encodeValue } from '../src/engine/values';
import { ALLOWED_NODE_TYPES, FORBIDDEN_NODE_TYPES, isAllowedNodeType } from '../src/engine/catalog/nodeTypes';
import { ToolRegistry } from '../src/engine/ToolRegistry';
import { zodToJsonSchemaLite } from '../src/engine/schemaDescribe';

describe('engine tool schemas', () => {
  const nodeAdd = toolSchemas['engine.node_add'];

  it('accepts a valid node_add and defaults parentPath to "."', () => {
    const parsed = nodeAdd.parse({ projectId: 'p-1', scenePath: 'res://scenes/main.tscn', type: 'CSGBox3D', name: 'Floor', properties: { size: [4, 1, 4] } });
    expect(parsed.parentPath).toBe('.');
  });

  it.each([
    ['network node type', { type: 'HTTPRequest' }],
    ['path traversal', { scenePath: 'res://../etc/passwd.tscn' }],
    ['protected .sina path', { scenePath: 'res://.sina/x.tscn' }],
    ['addons path', { scenePath: 'res://addons/x.tscn' }],
    ['non res path', { scenePath: '/etc/x.tscn' }],
    ['non-scene extension', { scenePath: 'res://scenes/main.gd' }],
    ['bad node name', { name: '../Escape' }],
    ['bad project id', { projectId: '../../root' }],
    ['unknown key', { extra: true }],
  ])('rejects %s', (_label, patch) => {
    const base = { projectId: 'p-1', scenePath: 'res://scenes/main.tscn', type: 'Node3D', name: 'A' };
    expect(nodeAdd.safeParse({ ...base, ...patch }).success).toBe(false);
  });

  it('never lists a forbidden class as an allowed node type', () => {
    for (const forbidden of FORBIDDEN_NODE_TYPES) expect(isAllowedNodeType(forbidden)).toBe(false);
    expect(ALLOWED_NODE_TYPES).toContain('CharacterBody3D');
  });

  it('run_headless bounds frames and timeout', () => {
    const schema = toolSchemas['engine.run_headless'];
    expect(schema.parse({ projectId: 'p' })).toMatchObject({ frames: 300, timeoutMs: 20000, selfTest: false });
    expect(schema.safeParse({ projectId: 'p', frames: 999999 }).success).toBe(false);
    expect(schema.safeParse({ projectId: 'p', timeoutMs: 600000 }).success).toBe(false);
  });

  it('script_write caps the source at 512 KB', () => {
    const schema = toolSchemas['engine.script_write'];
    expect(schema.safeParse({ projectId: 'p', path: 'res://a.gd', source: 'x'.repeat(512 * 1024 + 1) }).success).toBe(false);
    expect(schema.safeParse({ projectId: 'p', path: 'res://a.gd', source: 'extends Node' }).success).toBe(true);
  });

  it('describes every tool as a JSON-schema-like object', () => {
    const described = new ToolRegistry().describe();
    expect(described.map((d) => d.name)).toContain('engine.export_web');
    expect(zodToJsonSchemaLite(toolSchemas['engine.project_create'])).toMatchObject({ type: 'object', required: expect.arrayContaining(['projectId', 'template', 'name']) });
  });
});

describe('engine property encoding', () => {
  it('tags vectors, colors, shapes, meshes and environments', () => {
    const { props, rejected } = encodeProperties('CSGBox3D', { size: [1, 2, 3], use_collision: true, material: { material: { color: '#ff0000' } } });
    expect(rejected).toEqual([]);
    expect(props).toEqual({ size: { $t: 'v3', v: [1, 2, 3] }, use_collision: true, material: { $t: 'material', color: '#ff0000' } });
    expect(encodeValue('shape3d', { shape: { kind: 'capsule', radius: 0.4, height: 1.6 } })).toEqual({ ok: true, value: { $t: 'shape', kind: 'capsule', radius: 0.4, height: 1.6 } });
    expect(encodeValue('env', { environment: { background: '#000000' } })).toMatchObject({ ok: true });
  });

  it('rejects unknown properties and wrong shapes with a reason', () => {
    const { rejected } = encodeProperties('Label', { text: 5 as any, script: 'res://x.gd', bogus: 1 });
    expect(rejected.map((r) => r.key).sort()).toEqual(['bogus', 'script', 'text']);
    expect(encodeValue('color', { color: 'red' })).toMatchObject({ ok: false });
    expect(encodeValue('shape3d', { shape: { kind: 'rect2d', size: [1, 1] } })).toMatchObject({ ok: false });
  });

  it('script variables accept only plain data', () => {
    expect(encodeScriptVar(3)).toEqual({ ok: true, value: 3 });
    expect(encodeScriptVar({ nodePath: '../Player' })).toEqual({ ok: true, value: { $t: 'nodepath', v: '../Player' } });
    expect(encodeScriptVar({ resource: 'res://x.gd' })).toMatchObject({ ok: false });
  });
});
