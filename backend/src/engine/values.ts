/**
 * Converts agent-facing property values into the tagged JSON values the
 * Godot op interpreter decodes (see tools/godot-engine-runner/sina/sina_ops.gd).
 * Unknown properties and wrong value shapes are rejected with a reason.
 */
import { AllowedNodeType, PropertyKind, propertyKind } from './catalog/nodeTypes';
import { PropertyValue, environmentSpec, hexColor, meshSpec, shape2dSpec, shape3dSpec, vec2, vec3 } from './types';

export type Encoded = { ok: true; value: unknown } | { ok: false; reason: string };

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function encodeValue(kind: PropertyKind, value: unknown): Encoded {
  switch (kind) {
    case 'number':
      return typeof value === 'number' ? { ok: true, value } : { ok: false, reason: 'expected a number' };
    case 'int':
      return typeof value === 'number' && Number.isInteger(value) ? { ok: true, value } : { ok: false, reason: 'expected an integer' };
    case 'bool':
      return typeof value === 'boolean' ? { ok: true, value } : { ok: false, reason: 'expected true/false' };
    case 'string':
      return typeof value === 'string' ? { ok: true, value } : { ok: false, reason: 'expected a string' };
    case 'vec2':
      return vec2.safeParse(value).success ? { ok: true, value: { $t: 'v2', v: value } } : { ok: false, reason: 'expected [x, y]' };
    case 'vec3':
      return vec3.safeParse(value).success ? { ok: true, value: { $t: 'v3', v: value } } : { ok: false, reason: 'expected [x, y, z]' };
    case 'deg3':
      return vec3.safeParse(value).success ? { ok: true, value: { $t: 'deg3', v: value } } : { ok: false, reason: 'expected [x, y, z] degrees' };
    case 'color': {
      const raw = isObject(value) ? value.color : value;
      return hexColor.safeParse(raw).success ? { ok: true, value: { $t: 'color', v: raw } } : { ok: false, reason: 'expected {color:"#RRGGBB"}' };
    }
    case 'nodepath': {
      const raw = isObject(value) ? value.nodePath : value;
      return typeof raw === 'string' && /^[A-Za-z0-9_./]{1,200}$/.test(raw) ? { ok: true, value: { $t: 'nodepath', v: raw } } : { ok: false, reason: 'expected {nodePath}' };
    }
    case 'res':
      return isObject(value) && typeof value.resource === 'string' ? { ok: true, value: { $t: 'res', v: value.resource } } : { ok: false, reason: 'expected {resource:"res://…"}' };
    case 'shape3d': {
      const parsed = isObject(value) ? shape3dSpec.safeParse(value.shape) : null;
      return parsed?.success ? { ok: true, value: { $t: 'shape', ...parsed.data } } : { ok: false, reason: 'expected {shape:{kind:box|sphere|capsule|cylinder,…}}' };
    }
    case 'shape2d': {
      const parsed = isObject(value) ? shape2dSpec.safeParse(value.shape) : null;
      return parsed?.success ? { ok: true, value: { $t: 'shape', ...parsed.data } } : { ok: false, reason: 'expected {shape:{kind:rect2d|circle2d,…}}' };
    }
    case 'mesh': {
      const parsed = isObject(value) ? meshSpec.safeParse(value.mesh) : null;
      return parsed?.success ? { ok: true, value: { $t: 'mesh', ...parsed.data } } : { ok: false, reason: 'expected {mesh:{kind,…}}' };
    }
    case 'material': {
      const material = isObject(value) ? value.material : undefined;
      const parsed = isObject(material) && hexColor.safeParse(material.color).success;
      return parsed ? { ok: true, value: { $t: 'material', ...(material as object) } } : { ok: false, reason: 'expected {material:{color:"#RRGGBB"}}' };
    }
    case 'env': {
      const parsed = isObject(value) ? environmentSpec.safeParse(value.environment) : null;
      return parsed?.success ? { ok: true, value: { $t: 'env', ...parsed.data } } : { ok: false, reason: 'expected {environment:{background:"#RRGGBB",…}}' };
    }
    default:
      return { ok: false, reason: 'unsupported property kind' };
  }
}

/** Encode a property map for a node type; returns encoded props and rejections. */
export function encodeProperties(
  type: AllowedNodeType,
  properties: Record<string, PropertyValue> | undefined,
): { props: Record<string, unknown>; rejected: Array<{ key: string; reason: string }> } {
  const props: Record<string, unknown> = {};
  const rejected: Array<{ key: string; reason: string }> = [];
  for (const [key, value] of Object.entries(properties || {})) {
    const kind = propertyKind(type, key);
    if (!kind) {
      rejected.push({ key, reason: `property not allowed on ${type}` });
      continue;
    }
    const encoded = encodeValue(kind, value);
    if (encoded.ok) props[key] = encoded.value;
    else rejected.push({ key, reason: encoded.reason });
  }
  return { props, rejected };
}

/** Script variables (exported vars): scalars, vectors, colors and node paths only. */
export function encodeScriptVar(value: PropertyValue): Encoded {
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') return { ok: true, value };
  if (Array.isArray(value)) return encodeValue(value.length === 2 ? 'vec2' : 'vec3', value);
  if (isObject(value) && 'color' in value) return encodeValue('color', value);
  if (isObject(value) && 'nodePath' in value) return encodeValue('nodepath', value);
  return { ok: false, reason: 'script variables accept numbers, booleans, strings, vectors, colors and node paths' };
}
