import * as THREE from 'three';
import { fxConfig as cfg } from '../config/fx';
import type { Surface } from '../world/physics';

const MARK_COLOR: Record<Surface, number> = {
  asphalt: 0x17151b,
  cobble: 0x2a2526,
  gravel: 0x5a4c3c,
  grass: 0x4b3a22,
  metal: 0x24252c,
};

const vertexShader = /* glsl */ `
  attribute float aAlpha;
  attribute float aBirth;
  attribute float aSide;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uLife;
  varying float vAlpha;
  varying float vSide;
  varying vec3 vColor;
  void main() {
    float age = uTime - aBirth;
    float fade = clamp(1.0 - age / uLife, 0.0, 1.0);
    vAlpha = aAlpha * fade * fade;
    vSide = aSide;
    vColor = aColor;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  varying float vAlpha;
  varying float vSide;
  varying vec3 vColor;
  void main() {
    // soft edges and tyre tread grooves across the width
    float edge = smoothstep(0.0, 0.18, vSide) * smoothstep(1.0, 0.82, vSide);
    float tread = 0.72 + 0.28 * step(0.5, fract(vSide * 5.0));
    float a = vAlpha * edge * tread;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a);
  }
`;

interface Trail {
  last: THREE.Vector3 | null;
  left: THREE.Vector3;
  right: THREE.Vector3;
  alpha: number;
}

/**
 * Skid marks as one ring-buffer mesh of quads (a single draw call). Each wheel
 * lays a continuous band while it slips; opacity and width follow slip and speed,
 * colour follows the road surface, and marks fade out on the GPU.
 */
export class SkidMarks {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.BufferGeometry();
  private pos: THREE.BufferAttribute;
  private alpha: THREE.BufferAttribute;
  private birth: THREE.BufferAttribute;
  private color: THREE.BufferAttribute;
  private cursor = 0;
  private count = 0;
  private trails: Trail[] = [];
  private material: THREE.ShaderMaterial;
  private dirtyFrom = Infinity;
  private dirtyTo = -1;
  private tmp = new THREE.Vector3();
  private tmpSide = new THREE.Vector3();
  private col = new THREE.Color();

  constructor(scene: THREE.Scene, wheels: number) {
    const n = cfg.skidMaxSegments;
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 4 * 3), 3);
    this.alpha = new THREE.BufferAttribute(new Float32Array(n * 4), 1);
    this.birth = new THREE.BufferAttribute(new Float32Array(n * 4).fill(-1e6), 1);
    this.color = new THREE.BufferAttribute(new Float32Array(n * 4 * 3), 3);
    const side = new Float32Array(n * 4);
    const idx = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) {
      side.set([0, 1, 0, 1], i * 4);
      const v = i * 4;
      idx.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], i * 6);
    }
    for (const a of [this.pos, this.alpha, this.birth, this.color]) a.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.pos);
    this.geo.setAttribute('aAlpha', this.alpha);
    this.geo.setAttribute('aBirth', this.birth);
    this.geo.setAttribute('aColor', this.color);
    this.geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { uTime: { value: 0 }, uLife: { value: cfg.skidLifetime } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.Mesh(this.geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 0;
    scene.add(this.mesh);
    for (let i = 0; i < wheels; i++) {
      this.trails.push({ last: null, left: new THREE.Vector3(), right: new THREE.Vector3(), alpha: 0 });
    }
  }

  /** End the current band of a wheel (no slip / airborne). */
  lift(wheel: number) {
    this.trails[wheel].last = null;
  }

  /**
   * Continue the band of a wheel. intensity 0..1 drives opacity and width.
   */
  mark(wheel: number, contact: THREE.Vector3, normal: THREE.Vector3, intensity: number, surface: Surface, time: number) {
    const tr = this.trails[wheel];
    const p = this.tmp.copy(contact).addScaledVector(normal, 0.02);
    const width = cfg.skidWidth * (0.75 + 0.35 * intensity);
    const alpha = cfg.skidMaxOpacity * Math.min(1, 0.25 + intensity);
    if (!tr.last) {
      tr.last = p.clone();
      tr.alpha = 0; // fade in from the first point
      return;
    }
    const dist = p.distanceTo(tr.last);
    if (dist < cfg.skidSegmentLength) return;
    if (dist > 3) {
      tr.last.copy(p);
      tr.alpha = 0;
      return;
    }
    const dir = p.clone().sub(tr.last).normalize();
    const side = this.tmpSide.crossVectors(normal, dir).normalize().multiplyScalar(width / 2);
    const newL = p.clone().add(side);
    const newR = p.clone().sub(side);
    const firstSeg = tr.alpha === 0 && tr.left.lengthSq() === 0;
    if (tr.alpha === 0 || firstSeg) {
      // start edge sits at the previous point
      tr.left.copy(tr.last).add(side);
      tr.right.copy(tr.last).sub(side);
    }
    this.col.setHex(MARK_COLOR[surface]);
    this.writeQuad(tr.left, tr.right, newL, newR, tr.alpha, alpha, time);
    tr.left.copy(newL);
    tr.right.copy(newR);
    tr.last.copy(p);
    tr.alpha = alpha;
  }

  private writeQuad(l0: THREE.Vector3, r0: THREE.Vector3, l1: THREE.Vector3, r1: THREE.Vector3, a0: number, a1: number, time: number) {
    const i = this.cursor;
    const v = i * 4;
    const P = this.pos.array as Float32Array;
    P.set([l0.x, l0.y, l0.z, r0.x, r0.y, r0.z, l1.x, l1.y, l1.z, r1.x, r1.y, r1.z], v * 3);
    (this.alpha.array as Float32Array).set([a0, a0, a1, a1], v);
    (this.birth.array as Float32Array).fill(time, v, v + 4);
    const C = this.color.array as Float32Array;
    for (let k = 0; k < 4; k++) C.set([this.col.r, this.col.g, this.col.b], (v + k) * 3);
    this.dirtyFrom = Math.min(this.dirtyFrom, i);
    this.dirtyTo = Math.max(this.dirtyTo, i);
    this.cursor = (this.cursor + 1) % cfg.skidMaxSegments;
    this.count = Math.min(this.count + 1, cfg.skidMaxSegments);
  }

  update(time: number) {
    this.material.uniforms.uTime.value = time;
    this.material.uniforms.uLife.value = cfg.skidLifetime;
    if (this.dirtyTo < 0) return;
    const from = this.dirtyFrom * 4;
    const len = (this.dirtyTo - this.dirtyFrom + 1) * 4;
    for (const [attr, size] of [
      [this.pos, 3],
      [this.alpha, 1],
      [this.birth, 1],
      [this.color, 3],
    ] as [THREE.BufferAttribute, number][]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(from * size, len * size);
      attr.needsUpdate = true;
    }
    this.geo.setDrawRange(0, this.count * 6);
    this.dirtyFrom = Infinity;
    this.dirtyTo = -1;
  }
}
