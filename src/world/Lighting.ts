import * as THREE from 'three';
import { lightingConfig as cfg } from '../config/lighting';
import type { Quality } from '../game/Settings';

/**
 * Sun, sky light and real-time shadows.
 * The sun's shadow box follows the taxi (a little ahead of it, where the camera looks), so one
 * shadow map covers the part of the city that is on screen. Its position snaps to whole shadow
 * texels, so shadow edges don't crawl while driving. Shadows are off at low quality.
 * Shadow flags are set on every lit, opaque mesh in the scene, also on ones added later
 * (traffic, passengers, a new district), by a cheap periodic scan.
 */
const LIT = new Set(['MeshLambertMaterial', 'MeshPhongMaterial', 'MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshToonMaterial']);

export class Lighting {
  readonly sun: THREE.DirectionalLight;
  readonly sky: THREE.HemisphereLight;
  private dir = new THREE.Vector3();
  private center = new THREE.Vector3();
  private scanT = 0;
  private enabled = false;
  private seen = new WeakSet<THREE.Object3D>();
  private box = new THREE.Box3();

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
  ) {
    renderer.toneMapping = cfg.toneMapping;
    renderer.toneMappingExposure = cfg.exposure;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    this.sky = new THREE.HemisphereLight(cfg.skyColor, cfg.groundColor, cfg.skyIntensity);
    scene.add(this.sky);
    this.sun = new THREE.DirectionalLight(cfg.sunColor, cfg.sunIntensity);
    this.dir.set(...cfg.sunDir).normalize();
    this.sun.position.copy(this.dir).multiplyScalar(cfg.sunDistance);
    const s = this.sun.shadow;
    s.bias = cfg.bias;
    s.normalBias = cfg.normalBias;
    s.radius = cfg.radius;
    s.intensity = cfg.shadowStrength;
    scene.add(this.sun, this.sun.target);
  }

  /** extra halvings of the shadow map taken at run time (never down to off: see degrade) */
  private dropped = 0;
  private quality: Quality = 'high';
  /** at the last step the shadow map is only redrawn every other frame */
  private everyOther = false;
  private frameNo = 0;

  setQuality(q: Quality) {
    this.quality = q;
    this.dropped = 0;
    this.everyOther = false;
    this.apply();
  }

  /**
   * Cheaper shadows when the frame rate stays low although the resolution is already at its
   * minimum: a smaller shadow map (2048 → 1024 → 512), then redrawn only every other frame.
   * Shadows are never switched off while driving: that would recompile every shader at once,
   * which freezes a phone or tablet for seconds. Returns false if there is nothing left to drop.
   */
  degrade(): boolean {
    if (!this.enabled) return false;
    if (this.sun.shadow.mapSize.x > 512) {
      this.dropped++;
      this.apply();
      return true;
    }
    if (this.everyOther) return false;
    this.everyOther = true;
    return true;
  }

  private apply() {
    const base = cfg.shadowMapSize[this.quality] ?? 0;
    const size = base > 0 ? Math.max(512, base >> this.dropped) : 0;
    const half = cfg.shadowHalfSize[this.quality] ?? 40;
    const was = this.enabled;
    this.enabled = size > 0;
    this.renderer.shadowMap.enabled = this.enabled;
    this.renderer.shadowMap.autoUpdate = true;
    this.sun.castShadow = this.enabled;
    const s = this.sun.shadow;
    if (this.enabled) {
      if (s.mapSize.x !== size) {
        s.mapSize.set(size, size);
        s.map?.dispose();
        s.map = null;
      }
      const c = s.camera;
      c.left = -half;
      c.right = half;
      c.top = half;
      c.bottom = -half;
      c.near = 1;
      c.far = cfg.sunDistance * 2;
      c.updateProjectionMatrix();
    }
    // materials compiled with/without shadow code must recompile (only when that changed)
    if (was !== this.enabled) {
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material;
        if (m) for (const mm of Array.isArray(m) ? m : [m]) mm.needsUpdate = true;
      });
    }
    this.scanT = 0;
  }

  /**
   * @param focus the taxi position
   * @param look horizontal direction the camera looks (the shadow box is pushed that way)
   */
  update(dt: number, focus: THREE.Vector3, look: THREE.Vector3) {
    this.scanT -= dt;
    if (this.scanT <= 0) {
      this.scanT = 0.5;
      this.scan();
    }
    if (!this.enabled) return;
    if (this.everyOther) {
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = (this.frameNo++ & 1) === 0;
    }
    const half = this.sun.shadow.camera.right;
    this.center.set(focus.x + look.x * half * cfg.lead, 0, focus.z + look.z * half * cfg.lead);
    // snap the box to whole texels in light space, so edges stay still while it moves
    const texel = (half * 2) / this.sun.shadow.mapSize.x;
    const right = this.v1.set(this.dir.z, 0, -this.dir.x).normalize();
    const up = this.v2.crossVectors(this.dir, right).normalize();
    const a = Math.round(this.center.dot(right) / texel) * texel;
    const b = Math.round(this.center.dot(up) / texel) * texel;
    const d = this.center.dot(this.dir);
    this.center.copy(right).multiplyScalar(a).addScaledVector(up, b).addScaledVector(this.dir, d);
    this.sun.target.position.copy(this.center);
    this.sun.position.copy(this.center).addScaledVector(this.dir, cfg.sunDistance);
  }
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();

  /** Give new meshes their shadow flags (once per object). */
  private scan() {
    this.scene.traverse((o) => {
      if (this.seen.has(o)) return;
      this.seen.add(o);
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || o.userData.noShadow) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      // only the lit built-in materials (not the sky dome's shader, not unlit or see-through parts)
      const lit = mats.every((m) => LIT.has(m.type) && !m.transparent);
      if (!lit) return;
      // flat things (ground, road markings) only receive: casting would just shade themselves
      const bb = this.box.setFromObject(mesh);
      mesh.castShadow = !o.userData.noCast && bb.max.y - bb.min.y > 0.2;
      mesh.receiveShadow = true;
    });
  }
}

/**
 * Darkens walls towards the ground (a cheap stand-in for ambient occlusion where the
 * building meets the pavement) and brightens them slightly towards the roof.
 * Works on merged world-space geometry (city chunks), no extra cost per frame.
 */
export function addGroundShade(m: THREE.Material, strength = cfg.wallShade, height = cfg.wallShadeHeight) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uShade = { value: new THREE.Vector2(strength, height) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vShadeY;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvShadeY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vShadeY;\nuniform vec2 uShade;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float shadeK = smoothstep(0.0, uShade.y, vShadeY);
        diffuseColor.rgb *= mix(1.0 - uShade.x, 1.0, shadeK * shadeK) * (1.0 + 0.0025 * clamp(vShadeY - uShade.y, 0.0, 40.0));`,
      );
  };
  m.customProgramCacheKey = () => 'groundShade';
}
