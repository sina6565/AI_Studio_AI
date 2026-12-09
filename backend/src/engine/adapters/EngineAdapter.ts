import { EngineCallContext, EngineId, EngineToolInput, EngineToolName, ToolResult } from '../types';

/** One engine behind the shared tool contract (docs §4.1). */
export interface EngineAdapter {
  readonly id: EngineId;
  readonly capabilities: ReadonlySet<EngineToolName>;
  health(): Promise<{ ok: boolean; engineVersion?: string; detail?: string }>;
  call<N extends EngineToolName>(name: N, input: EngineToolInput<N>, ctx: EngineCallContext): Promise<ToolResult>;
}
