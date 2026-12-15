/**
 * Allowlisted node types and properties for the SINA engine tool layer (E1).
 *
 * The agent can only create node types listed here and only set the
 * properties listed for that type (plus the common ones for its family).
 * Anything else is rejected with a reason before it reaches the engine.
 * Network, JavaScript-bridge, editor and GDExtension classes are never allowed.
 */

export const ALLOWED_NODE_TYPES = [
  'Node', 'Node2D', 'Node3D', 'Camera2D', 'Camera3D', 'DirectionalLight3D', 'OmniLight3D', 'SpotLight3D',
  'WorldEnvironment', 'MeshInstance3D', 'CSGBox3D', 'CSGSphere3D', 'CSGCylinder3D', 'CSGCombiner3D',
  'StaticBody3D', 'RigidBody3D', 'CharacterBody3D', 'Area3D', 'CollisionShape3D', 'StaticBody2D',
  'CharacterBody2D', 'Area2D', 'CollisionShape2D', 'Sprite2D', 'AnimatedSprite2D', 'TileMapLayer', 'Label',
  'Button', 'Control', 'CanvasLayer', 'Timer', 'AudioStreamPlayer', 'AudioStreamPlayer3D', 'AnimationPlayer',
  'NavigationRegion3D', 'NavigationAgent3D', 'GPUParticles3D', 'GPUParticles2D',
] as const;

export type AllowedNodeType = (typeof ALLOWED_NODE_TYPES)[number];

/** Never instantiable through the tools, whatever the catalog says. */
export const FORBIDDEN_NODE_TYPES = [
  'HTTPRequest', 'HTTPClient', 'StreamPeerTCP', 'TCPServer', 'PacketPeerUDP', 'UDPServer', 'WebSocketPeer',
  'WebSocketMultiplayerPeer', 'WebRTCPeerConnection', 'WebRTCMultiplayerPeer', 'WebRTCDataChannel',
  'ENetMultiplayerPeer', 'ENetConnection', 'JavaScriptBridge', 'EditorPlugin', 'GDExtension', 'GDExtensionManager',
] as const;

/** Value kinds the tools accept; each maps to a tagged value in ops.json. */
export type PropertyKind =
  | 'number' | 'int' | 'bool' | 'string' | 'vec2' | 'vec3' | 'deg3' | 'color'
  | 'shape3d' | 'shape2d' | 'mesh' | 'material' | 'env' | 'nodepath' | 'res';

type PropertyTable = Record<string, PropertyKind>;

const NODE3D: PropertyTable = { position: 'vec3', rotation_degrees: 'vec3', scale: 'vec3', visible: 'bool' };
const NODE2D: PropertyTable = { position: 'vec2', rotation_degrees: 'number', scale: 'vec2', visible: 'bool', z_index: 'int' };
const CONTROL: PropertyTable = {
  position: 'vec2', size: 'vec2', visible: 'bool', anchor_left: 'number', anchor_top: 'number', anchor_right: 'number',
  anchor_bottom: 'number', offset_left: 'number', offset_top: 'number', offset_right: 'number', offset_bottom: 'number',
  modulate: 'color',
};
const BODY3D: PropertyTable = { ...NODE3D, collision_layer: 'int', collision_mask: 'int' };
const BODY2D: PropertyTable = { ...NODE2D, collision_layer: 'int', collision_mask: 'int' };
const LIGHT3D: PropertyTable = { ...NODE3D, light_color: 'color', light_energy: 'number', shadow_enabled: 'bool' };
const CSG: PropertyTable = { ...NODE3D, use_collision: 'bool', material: 'material' };

export const NODE_PROPERTIES: Record<AllowedNodeType, PropertyTable> = {
  Node: {},
  Node2D: NODE2D,
  Node3D: NODE3D,
  Camera2D: {
    ...NODE2D, zoom: 'vec2', enabled: 'bool', position_smoothing_enabled: 'bool', position_smoothing_speed: 'number',
    limit_left: 'int', limit_top: 'int', limit_right: 'int', limit_bottom: 'int',
  },
  Camera3D: { ...NODE3D, fov: 'number', near: 'number', far: 'number', current: 'bool' },
  DirectionalLight3D: LIGHT3D,
  OmniLight3D: { ...LIGHT3D, omni_range: 'number' },
  SpotLight3D: { ...LIGHT3D, spot_range: 'number', spot_angle: 'number' },
  WorldEnvironment: { environment: 'env' },
  MeshInstance3D: { ...NODE3D, mesh: 'mesh', cast_shadow: 'int' },
  CSGBox3D: { ...CSG, size: 'vec3' },
  CSGSphere3D: { ...CSG, radius: 'number', radial_segments: 'int', rings: 'int' },
  CSGCylinder3D: { ...CSG, radius: 'number', height: 'number', sides: 'int' },
  CSGCombiner3D: { ...NODE3D, use_collision: 'bool' },
  StaticBody3D: BODY3D,
  RigidBody3D: { ...BODY3D, mass: 'number', gravity_scale: 'number', freeze: 'bool' },
  CharacterBody3D: BODY3D,
  Area3D: { ...BODY3D, monitoring: 'bool', monitorable: 'bool' },
  CollisionShape3D: { ...NODE3D, shape: 'shape3d', disabled: 'bool' },
  StaticBody2D: BODY2D,
  CharacterBody2D: BODY2D,
  Area2D: { ...BODY2D, monitoring: 'bool', monitorable: 'bool' },
  CollisionShape2D: { ...NODE2D, shape: 'shape2d', disabled: 'bool' },
  Sprite2D: { ...NODE2D, texture: 'res', modulate: 'color', centered: 'bool', flip_h: 'bool', flip_v: 'bool' },
  AnimatedSprite2D: { ...NODE2D, sprite_frames: 'res', animation: 'string', autoplay: 'string', modulate: 'color' },
  TileMapLayer: { ...NODE2D, tile_set: 'res', enabled: 'bool' },
  Label: {
    ...CONTROL, text: 'string', horizontal_alignment: 'int', vertical_alignment: 'int', autowrap_mode: 'int',
    'theme_override_font_sizes/font_size': 'int', 'theme_override_colors/font_color': 'color',
    'theme_override_colors/font_outline_color': 'color', 'theme_override_constants/outline_size': 'int',
  },
  Button: { ...CONTROL, text: 'string', disabled: 'bool', 'theme_override_font_sizes/font_size': 'int' },
  Control: CONTROL,
  CanvasLayer: { layer: 'int', visible: 'bool' },
  Timer: { wait_time: 'number', one_shot: 'bool', autostart: 'bool' },
  AudioStreamPlayer: { stream: 'res', volume_db: 'number', autoplay: 'bool' },
  AudioStreamPlayer3D: { ...NODE3D, stream: 'res', volume_db: 'number', autoplay: 'bool', max_distance: 'number' },
  AnimationPlayer: { autoplay: 'string' },
  NavigationRegion3D: { ...NODE3D, enabled: 'bool' },
  NavigationAgent3D: { target_desired_distance: 'number', path_desired_distance: 'number', max_speed: 'number' },
  GPUParticles3D: { ...NODE3D, amount: 'int', lifetime: 'number', emitting: 'bool', one_shot: 'bool' },
  GPUParticles2D: { ...NODE2D, amount: 'int', lifetime: 'number', emitting: 'bool', one_shot: 'bool' },
};

export function isAllowedNodeType(type: string): type is AllowedNodeType {
  return (ALLOWED_NODE_TYPES as readonly string[]).includes(type);
}

export function propertyKind(type: AllowedNodeType, property: string): PropertyKind | undefined {
  return Object.prototype.hasOwnProperty.call(NODE_PROPERTIES[type], property) ? NODE_PROPERTIES[type][property] : undefined;
}
