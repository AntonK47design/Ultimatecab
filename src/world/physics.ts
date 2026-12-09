import type RAPIER from '@dimforge/rapier3d-compat';

/** Interaction groups: upper 16 bits = membership, lower 16 bits = filter. */
const G_STATIC = 0x0001;
const G_PROP = 0x0002;
const G_CHASSIS = 0x0004;
const groups = (membership: number, filter: number) => ((membership & 0xffff) << 16) | (filter & 0xffff);

export const GROUP_STATIC = groups(G_STATIC, 0xffff);
export const GROUP_PROP = groups(G_PROP, 0xffff);
export const GROUP_CHASSIS = groups(G_CHASSIS, 0xffff);
/** Wheel rays and camera rays only see static geometry, never props (no climbing on cones). */
export const QUERY_STATIC = groups(0xffff, G_STATIC);

export type ImpactMaterial = 'metal' | 'glass' | 'wood' | 'plastic' | 'hydrant' | 'concrete' | 'rubber';
export type Surface = 'asphalt' | 'cobble' | 'gravel' | 'grass' | 'metal';

export interface ColliderInfo {
  material: ImpactMaterial;
  surface?: Surface;
  grip?: number;
  isProp?: boolean;
  isCar?: boolean;
  /** moving traffic car (gets knocked loose when hit) */
  isTraffic?: boolean;
}

/** Collider handle → gameplay/audio info. */
const registry = new Map<number, ColliderInfo>();

export function tagCollider(c: RAPIER.Collider, info: ColliderInfo) {
  registry.set(c.handle, info);
}

export function colliderInfo(handle: number): ColliderInfo | undefined {
  return registry.get(handle);
}

export const surfaceGrip: Record<Surface, number> = {
  asphalt: 1,
  cobble: 0.88, // Brownstones streets: a little less grip
  gravel: 0.74, // harbour: loose, made for drifting
  grass: 0.75,
  metal: 0.9,
};
