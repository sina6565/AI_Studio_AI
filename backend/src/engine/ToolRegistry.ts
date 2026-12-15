/**
 * Engine tool registry: one entry point for every engine tool call.
 * Validates input with the tool's zod schema, routes to the engine adapter,
 * and writes an audit line {userId, jobId, tool, inputHash, durationMs, ok}.
 * Script sources are never logged, only their hash.
 */
import crypto from 'crypto';
import { zodToJsonSchemaLite } from './schemaDescribe';
import logger from '../utils/logger';
import { EngineAdapter } from './adapters/EngineAdapter';
import { EngineCallContext, EngineId, EngineToolName, ENGINE_TOOL_NAMES, ToolResult, toolSchemas } from './types';

export interface AuditEntry {
  userId: string;
  jobId?: string;
  tool: EngineToolName;
  engine: EngineId;
  inputHash: string;
  durationMs: number;
  ok: boolean;
  errorCode?: string;
}

export class ToolRegistry {
  private readonly adapters = new Map<EngineId, EngineAdapter>();
  readonly audit: AuditEntry[] = [];

  register(adapter: EngineAdapter): void {
    this.adapters.set(adapter.id, adapter);
  }

  adapter(engine: EngineId): EngineAdapter | undefined {
    return this.adapters.get(engine);
  }

  describe(): Array<{ name: EngineToolName; inputSchema: unknown; engines: EngineId[] }> {
    return ENGINE_TOOL_NAMES.map((name) => ({
      name,
      inputSchema: zodToJsonSchemaLite(toolSchemas[name]),
      engines: [...this.adapters.values()].filter((a) => a.capabilities.has(name)).map((a) => a.id),
    }));
  }

  async call(name: string, rawInput: unknown, ctx: EngineCallContext, engine: EngineId = 'godot4'): Promise<ToolResult> {
    const started = Date.now();
    const inputHash = crypto.createHash('sha256').update(JSON.stringify(rawInput ?? null)).digest('hex').slice(0, 16);
    const finish = (tool: EngineToolName, result: ToolResult): ToolResult => {
      const entry: AuditEntry = {
        userId: ctx.userId, jobId: ctx.jobId, tool, engine, inputHash, durationMs: Date.now() - started, ok: result.ok,
        ...(result.error ? { errorCode: result.error.code } : {}),
      };
      this.audit.push(entry);
      if (this.audit.length > 1000) this.audit.splice(0, this.audit.length - 1000);
      logger.info(`[EngineTools] ${JSON.stringify(entry)}`);
      return result;
    };
    if (!(ENGINE_TOOL_NAMES as string[]).includes(name)) {
      return { ok: false, error: { code: 'UNKNOWN_TOOL', message: `Unknown engine tool: ${name}` } };
    }
    const tool = name as EngineToolName;
    const adapter = this.adapters.get(engine);
    if (!adapter) return finish(tool, { ok: false, error: { code: 'ENGINE_UNAVAILABLE', message: `Engine ${engine} is not registered` } });
    if (!adapter.capabilities.has(tool)) return finish(tool, { ok: false, error: { code: 'UNSUPPORTED_CAPABILITY', message: `${engine} does not support ${tool}` } });
    if (ctx.deadline && Date.now() > ctx.deadline) return finish(tool, { ok: false, error: { code: 'BUDGET_EXCEEDED', message: 'Job time budget exhausted' } });
    const parsed = toolSchemas[tool].safeParse(rawInput);
    if (!parsed.success) {
      return finish(tool, {
        ok: false,
        error: { code: 'SCHEMA', message: 'Invalid tool input' },
        diagnostics: parsed.error.issues.slice(0, 20).map((issue) => ({ severity: 'error', source: 'schema', message: `${issue.path.join('.') || '(input)'}: ${issue.message}` })),
      });
    }
    try {
      return finish(tool, await adapter.call(tool, parsed.data as any, ctx));
    } catch (error) {
      logger.error(`[EngineTools] ${tool} crashed`, error);
      return finish(tool, { ok: false, error: { code: 'INTERNAL', message: (error as Error).message || 'Engine tool failed' } });
    }
  }
}
