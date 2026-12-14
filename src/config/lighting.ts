import * as THREE from 'three';
import { palette } from './palette';

/** Sun, sky light, shadows and tone mapping (see `src/world/Lighting.ts`). */
export const lightingConfig = {
  /** none: the palette is authored for plain sRGB output (tone mappers crush the dark asphalt) */
  toneMapping: THREE.NoToneMapping as THREE.ToneMapping,
  exposure: 1.0,
  skyColor: palette.skyTop,
  groundColor: 0xb08f7a,
  skyIntensity: 2.1,
  sunColor: 0xffdcae,
  sunIntensity: 2.6,
  /** direction towards the sun (warm afternoon sun, high enough that streets aren't all in shade) */
  sunDir: [-38, 68, 55] as [number, number, number],
  /** share of the sunlight a shadow takes away (1 = full): soft, readable shade, the city keeps its colours */
  shadowStrength: 0.6,
  sunDistance: 120,
  /** shadow map size per quality; 0 = no shadows (medium is the phone / tablet default) */
  shadowMapSize: { low: 0, medium: 0, high: 2048 } as Record<string, number>,
  /** half width of the shadowed square around the taxi (m) */
  shadowHalfSize: { low: 40, medium: 42, high: 60 } as Record<string, number>,
  /** share of the half size the box is pushed ahead of the taxi, where the camera looks */
  lead: 0.55,
  bias: -0.0004,
  normalBias: 0.06,
  radius: 2,
  /** walls darken by this share at the ground … */
  wallShade: 0.38,
  /** … fading out over this height (m) */
  wallShadeHeight: 2.6,
};
