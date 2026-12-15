/**
 * Tiny zod → JSON-schema-ish describer for tool discovery (no extra dependency).
 * Good enough for listing tools to an agent; validation always uses zod itself.
 * Reads zod 4's public `def.type` discriminator.
 */
import type { ZodType } from 'zod';

type AnySchema = ZodType & { isOptional?: () => boolean };

export function zodToJsonSchemaLite(schema: ZodType): unknown {
  const def: any = (schema as any)?._zod?.def ?? (schema as any)?.def;
  switch (def?.type) {
    case 'object': {
      const shape: Record<string, AnySchema> = def.shape ?? {};
      const properties: Record<string, unknown> = {};
      const required: string[] = [];
      for (const [key, value] of Object.entries(shape)) {
        properties[key] = zodToJsonSchemaLite(value);
        if (!value.isOptional?.()) required.push(key);
      }
      return { type: 'object', properties, required, additionalProperties: false };
    }
    case 'string': return { type: 'string' };
    case 'number': return { type: 'number' };
    case 'boolean': return { type: 'boolean' };
    case 'literal': return def.values.length === 1 ? { const: def.values[0] } : { enum: [...def.values] };
    case 'enum': return { enum: Object.values(def.entries) };
    case 'array': return { type: 'array', items: zodToJsonSchemaLite(def.element) };
    case 'tuple': return { type: 'array', items: def.items.map((item: ZodType) => zodToJsonSchemaLite(item)) };
    case 'record': return { type: 'object', additionalProperties: zodToJsonSchemaLite(def.valueType) };
    case 'union': // discriminated unions are unions in zod 4
      return { anyOf: def.options.map((o: ZodType) => zodToJsonSchemaLite(o)) };
    case 'optional':
    case 'nullable':
    case 'readonly':
      return zodToJsonSchemaLite(def.innerType);
    case 'default': {
      const value = typeof def.defaultValue === 'function' ? def.defaultValue() : def.defaultValue;
      return { ...(zodToJsonSchemaLite(def.innerType) as object), default: value };
    }
    case 'pipe': return zodToJsonSchemaLite(def.in);
    default: return {};
  }
}
