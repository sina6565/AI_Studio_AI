/**
 * SINA-defined op format written to ops.json for sina_ops.gd (docs §12).
 * Values inside `props` / `vars` are already tagged by ../../values.ts.
 */
export type GodotOp =
  | { op: 'scene_create'; path: string; rootType: string; rootName: string }
  | { op: 'node_add'; scene: string; parent: string; type: string; name: string; props: Record<string, unknown> }
  | { op: 'node_set'; scene: string; node: string; props: Record<string, unknown> }
  | { op: 'node_remove'; scene: string; node: string }
  | { op: 'script_attach'; scene: string; node: string; script: string; vars: Record<string, unknown> }
  | { op: 'tree_get'; scene: string; depth: number };

export interface OpsDocument {
  version: 1;
  ops: GodotOp[];
}

export interface OpResult {
  i: number;
  ok: boolean;
  error?: string;
  nodePath?: string;
  applied?: string[];
  rejected?: Array<{ key: string; reason: string }>;
  removed?: number;
  tree?: SceneTreeNode;
}

export interface SceneTreeNode {
  name: string;
  type: string;
  path: string;
  script?: string;
  children: SceneTreeNode[];
}

export interface OpsResultDocument {
  version: 1;
  results: OpResult[];
  saved: string[];
  error?: string;
}
