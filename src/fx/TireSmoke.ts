import * as THREE from 'three';
import { fxConfig as cfg } from '../config/fx';
import type { Surface } from '../world/physics';

/** Smoke on asphalt/metal, dust on cobble and grass (art direction: "Staubwolken beim Driften"). */
const PUFF_COLOR: Record<Surface, number> = {
  asphalt: 0xf1ece6,
  metal: 0xe6e6ea,
  cobble: 0xe2cba6,
  gravel: 0xd8c49c,
  grass: 0xb5a06a,
};

const vertexShader = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform float uScale;
  uniform float uMaxSize;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = min(uMaxSize, aSize * uScale / max(0.1, -mv.z));
    // a point sprite has one depth: pull it towards the camera by its radius
    // so the road in front does not cut a hard edge into the puff
    mv.z += aSize * 1.5;
    vAlpha = aAlpha;
    vColor = aColor;
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = dot(c, c) * 4.0;
    // soft low-poly-ish puff: bright core, soft falloff, slightly shaded bottom
    float a = vAlpha * pow(clamp(1.0 - d, 0.0, 1.0), 1.6);
    if (a < 0.01) discard;
    float shade = 0.9 + 0.1 * (0.5 - gl_PointCoord.y);
    gl_FragColor = vec4(vColor * shade, a);
  }
`;

interface Puff {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  size: number; // growth multiplier
  strength: number;
  color: THREE.Color;
}

/** Pooled soft particles (one draw call) for tyre smoke and dust. */
export class TireSmoke {
  readonly points: THREE.Points;
  private puffs: Puff[] = [];
  private free: Puff[] = [];
  private posAttr: THREE.BufferAttribute;
  private sizeAttr: THREE.BufferAttribute;
  private alphaAttr: THREE.BufferAttribute;
  private colorAttr: THREE.BufferAttribute;
  private material: THREE.ShaderMaterial;
  private carry: number[] = [];

  constructor(scene: THREE.Scene) {
    const n = cfg.smokeMaxParticles;
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
    this.colorAttr = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('aSize', this.sizeAttr);
    geo.setAttribute('aAlpha', this.alphaAttr);
    geo.setAttribute('aColor', this.colorAttr);
    geo.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { uScale: { value: 400 }, uMaxSize: { value: 200 } },
      transparent: true,
      depthWrite: false,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    scene.add(this.points);
    for (let i = 0; i < n; i++) {
      this.free.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), age: 0, life: 1, size: 1, strength: 1, color: new THREE.Color() });
    }
  }

  /**
   * Emit for one wheel this frame. intensity 0..1 (slip), speed in m/s,
   * carVel = taxi velocity (puffs are left behind, not dragged along).
   */
  emit(wheel: number, front: boolean, dt: number, contact: THREE.Vector3, carVel: THREE.Vector3, intensity: number, speed: number, surface: Surface) {
    const rate = intensity * (cfg.smokeRate + speed * cfg.smokeRatePerSpeed) * (front ? cfg.smokeFrontFactor : 1);
    this.carry[wheel] = (this.carry[wheel] ?? 0) + rate * dt;
    while (this.carry[wheel] >= 1) {
      this.carry[wheel] -= 1;
      const p = this.free.pop() ?? this.puffs.shift();
      if (!p) return;
      p.pos.copy(contact);
      p.pos.x += (Math.random() - 0.5) * 0.4;
      p.pos.y += 0.35 + Math.random() * 0.25;
      p.pos.z += (Math.random() - 0.5) * 0.4;
      p.vel.copy(carVel).multiplyScalar(0.12 + Math.random() * 0.1);
      p.vel.x += (Math.random() - 0.5) * 1.6;
      p.vel.z += (Math.random() - 0.5) * 1.6;
      p.vel.y = cfg.smokeRise * (0.6 + Math.random() * 0.8);
      p.age = 0;
      p.life = cfg.smokeLife[0] + Math.random() * (cfg.smokeLife[1] - cfg.smokeLife[0]);
      p.size = (0.7 + Math.random() * 0.6) * (0.6 + 0.6 * intensity + Math.min(0.4, speed / 60));
      p.strength = Math.min(1, 0.35 + intensity * 0.8);
      p.color.setHex(PUFF_COLOR[surface]);
      this.puffs.push(p);
    }
  }

  update(dt: number, camera: THREE.PerspectiveCamera, viewportHeightPx: number) {
    this.material.uniforms.uMaxSize.value = viewportHeightPx * cfg.smokeMaxScreenSize;
    this.material.uniforms.uScale.value = viewportHeightPx / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const P = this.posAttr.array as Float32Array;
    const S = this.sizeAttr.array as Float32Array;
    const A = this.alphaAttr.array as Float32Array;
    const C = this.colorAttr.array as Float32Array;
    let n = 0;
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.puffs.splice(i, 1);
        this.free.push(p);
        continue;
      }
      const drag = Math.exp(-dt * 1.8);
      p.vel.x *= drag;
      p.vel.z *= drag;
      p.vel.y *= Math.exp(-dt * 0.6);
      p.pos.addScaledVector(p.vel, dt);
      const t = p.age / p.life;
      const fadeIn = Math.min(1, p.age / 0.12);
      P[n * 3] = p.pos.x;
      P[n * 3 + 1] = p.pos.y;
      P[n * 3 + 2] = p.pos.z;
      S[n] = (cfg.smokeStartSize + (cfg.smokeEndSize - cfg.smokeStartSize) * Math.sqrt(t)) * p.size;
      A[n] = cfg.smokeOpacity * p.strength * fadeIn * (1 - t) * (1 - t);
      C[n * 3] = p.color.r;
      C[n * 3 + 1] = p.color.g;
      C[n * 3 + 2] = p.color.b;
      n++;
    }
    this.points.geometry.setDrawRange(0, n);
    for (const a of [this.posAttr, this.sizeAttr, this.alphaAttr, this.colorAttr]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }
}
