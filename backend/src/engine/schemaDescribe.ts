/**
 * Tiny zod → JSON-schema-ish describer for tool discovery (no extra dependency).
 * Good enough for listing tools to an agent; validation always uses zod itself.
 */
import { z, ZodTypeAny } from 'zod';

export function zodToJsonSchemaLite(schema: ZodTypeAny): unknown {
  const def: any = (schema as any)._def;
  switch (def?.typeName) {
    case z.ZodFirstPartyTypeKind.ZodObject: {
      const shape = (schema as z.AnyZodObject).shape;
      const properties: Record<string, unknown> = {};
      const required: string[] = [];
      for (const [key, value] of Object.entries(shape)) {
        properties[key] = zodToJsonSchemaLite(value as ZodTypeAny);
        if (!(value as ZodTypeAny).isOptional()) required.push(key);
      }
      return { type: 'object', properties, required, additionalProperties: false };
    }
    case z.ZodFirstPartyTypeKind.ZodString: return { type: 'string' };
    case z.ZodFirstPartyTypeKind.ZodNumber: return { type: 'number' };
    case z.ZodFirstPartyTypeKind.ZodBoolean: return { type: 'boolean' };
    case z.ZodFirstPartyTypeKind.ZodLiteral: return { const: def.value };
    case z.ZodFirstPartyTypeKind.ZodEnum: return { enum: def.values };
    case z.ZodFirstPartyTypeKind.ZodArray: return { type: 'array', items: zodToJsonSchemaLite(def.type) };
    case z.ZodFirstPartyTypeKind.ZodTuple: return { type: 'array', items: def.items.map((item: ZodTypeAny) => zodToJsonSchemaLite(item)) };
    case z.ZodFirstPartyTypeKind.ZodRecord: return { type: 'object', additionalProperties: zodToJsonSchemaLite(def.valueType) };
    case z.ZodFirstPartyTypeKind.ZodUnion:
    case z.ZodFirstPartyTypeKind.ZodDiscriminatedUnion:
      return { anyOf: [...(def.options instanceof Map ? def.options.values() : def.options)].map((o: ZodTypeAny) => zodToJsonSchemaLite(o)) };
    case z.ZodFirstPartyTypeKind.ZodOptional:
    case z.ZodFirstPartyTypeKind.ZodNullable:
      return zodToJsonSchemaLite(def.innerType);
    case z.ZodFirstPartyTypeKind.ZodDefault: return { ...(zodToJsonSchemaLite(def.innerType) as object), default: def.defaultValue() };
    case z.ZodFirstPartyTypeKind.ZodEffects: return zodToJsonSchemaLite(def.schema);
    default: return {};
  }
}
