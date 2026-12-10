import * as THREE from 'three';
import type { Look } from '../ui/icons';

/**
 * Low-poly people, shared by the sidewalk crowd (instanced) and the passengers.
 *
 * Every figure is built from a handful of rigid parts with their own pivot
 * (hips, torso, head, two arms, two legs). Each vertex carries a colour *slot*
 * (skin, hair, shirt, …) instead of a fixed colour: the instanced crowd picks the
 * colour per instance in the shader, a passenger bakes its look into the vertices.
 * So 50 people with different clothes are still one draw call per part.
 */

export const enum Slot {
  Fixed = 0,
  Skin = 1,
  Hair = 2,
  Shirt = 3,
  Pants = 4,
  Accent = 5,
  Shoe = 6,
  /** lower arm: shirt with long sleeves, skin with short ones */
  Forearm = 7,
  /** lower leg: pants, or skin with shorts */
  Shin = 8,
}

export type BodyKind = 'tee' | 'coat' | 'dress';
export type HairKind = 'short' | 'long' | 'bun' | 'cap' | 'beanie' | 'bald';

export interface Outfit {
  body: BodyKind;
  hair: HairKind;
  accent: string;
  shoes: string;
  longSleeves: boolean;
  shorts: boolean;
  bag: boolean;
  /** shoulder width factor */
  build: number;
}

// ------------------------------------------------------------------ rig
/** Pivot heights (m, feet at 0, facing +z). */
export const RIG = {
  hip: 0.86,
  legX: 0.1,
  /** shoulder joint, relative to the hip pivot */
  shoulderY: 0.53,
  shoulderX: 0.255,
  /** neck joint, relative to the hip pivot */
  neckY: 0.64,
};

const EYE = 0x231f26;
/** Slightly big heads read better from the chase camera. */
const HEAD = 1.1;

class Kit {
  private pos: number[] = [];
  private nrm: number[] = [];
  private col: number[] = [];
  private slot: number[] = [];
  private c = new THREE.Color();

  add(geo: THREE.BufferGeometry, slot: Slot, m: THREE.Matrix4, color = 0xffffff) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(m);
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    this.c.set(color);
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nrm.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.slot.push(slot);
    }
    geo.dispose();
    if (g !== geo) g.dispose();
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('slot', new THREE.Float32BufferAttribute(this.slot, 1));
    g.computeBoundingSphere();
    return g;
  }
}

const M = (x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
const cyl = (rt: number, rb: number, h: number, seg = 8, open = true) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const dome = (r: number, cut = 0.5, ws = 10, hs = 4) => new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, Math.PI * cut);

// ------------------------------------------------------------------ parts
/** One leg, pivot at the hip joint. */
export function legGeometry() {
  return new Kit()
    .add(cyl(0.1, 0.085, 0.42), Slot.Pants, M(0, -0.21))
    .add(cyl(0.083, 0.068, 0.38), Slot.Shin, M(0, -0.6))
    .add(box(0.13, 0.085, 0.25), Slot.Shoe, M(0, -0.815, 0.045))
    .add(box(0.12, 0.03, 0.24), Slot.Fixed, M(0, -0.845, 0.045), 0x2b2733)
    .build();
}

/** One arm, pivot at the shoulder joint, hanging down. */
export function armGeometry() {
  return new Kit()
    .add(new THREE.SphereGeometry(0.078, 7, 4), Slot.Shirt, M(0, -0.01, 0, 1, 1, 1))
    .add(cyl(0.072, 0.062, 0.3, 7), Slot.Shirt, M(0, -0.15))
    .add(cyl(0.06, 0.05, 0.27, 7), Slot.Forearm, M(0, -0.43))
    .add(new THREE.IcosahedronGeometry(0.062, 0), Slot.Skin, M(0, -0.6, 0.005, 0.85, 1.1, 1))
    .build();
}

/** Torso, pivot at the hips. */
export function torsoGeometry(kind: BodyKind) {
  const k = new Kit();
  const zs = 0.6;
  // pelvis (belt line) and chest, tapering from the shoulders to the waist
  k.add(cyl(0.2, 0.205, 0.16, 8, false), Slot.Pants, M(0, 0.02, 0, 1, 1, 0.68));
  k.add(cyl(0.245, 0.195, 0.46, 8), Slot.Shirt, M(0, 0.3, 0, 1, 1, zs));
  k.add(dome(0.245, 0.5, 8, 3), Slot.Shirt, M(0, 0.53, 0, 1, 0.42, zs));
  k.add(cyl(0.068, 0.075, 0.14, 7), Slot.Skin, M(0, 0.62));
  if (kind === 'tee') {
    // round collar
    k.add(cyl(0.09, 0.1, 0.03, 8), Slot.Shirt, M(0, 0.585, 0, 1, 1, 0.9));
  } else if (kind === 'coat') {
    // long coat skirt over the legs, open front with the shirt showing, collar
    k.add(cyl(0.215, 0.255, 0.42, 8), Slot.Shirt, M(0, -0.15, 0, 1, 1, 0.66));
    k.add(box(0.1, 0.36, 0.02), Slot.Accent, M(0, 0.33, 0.152, 1, 1, 1, -0.12));
    k.add(cyl(0.1, 0.13, 0.07, 8), Slot.Shirt, M(0, 0.575, 0.01, 1, 1, 0.85));
    for (const s of [-1, 1]) k.add(box(0.03, 0.025, 0.03), Slot.Fixed, M(s * 0.04, 0.12 + 0.12 * (s + 1), 0.158), 0x2b2733);
  } else {
    // dress: flared skirt in the accent colour, a waist line
    k.add(cyl(0.2, 0.31, 0.44, 9), Slot.Accent, M(0, -0.16, 0, 1, 1, 0.78));
    k.add(cyl(0.205, 0.205, 0.04, 8), Slot.Accent, M(0, 0.08, 0, 1, 1, 0.66));
    k.add(cyl(0.1, 0.11, 0.03, 8), Slot.Accent, M(0, 0.585, 0, 1, 1, 0.9));
  }
  return k.build();
}

/** Backpack, pivot at the hips (moves with the torso). */
export function bagGeometry() {
  return new Kit()
    .add(box(0.28, 0.34, 0.13), Slot.Accent, M(0, 0.34, -0.2))
    .add(box(0.2, 0.13, 0.05), Slot.Accent, M(0, 0.24, -0.28))
    .add(box(0.04, 0.3, 0.27), Slot.Fixed, M(-0.13, 0.42, -0.04), 0x3a3540)
    .add(box(0.04, 0.3, 0.27), Slot.Fixed, M(0.13, 0.42, -0.04), 0x3a3540)
    .build();
}

/** Head with face, pivot at the neck joint. */
export function headGeometry() {
  return new Kit()
    .add(new THREE.IcosahedronGeometry(0.2, 1), Slot.Skin, M(0, 0.18, 0, 0.92, 1.06, 0.98))
    .add(box(0.045, 0.07, 0.06), Slot.Skin, M(0, 0.15, 0.19, 1, 1, 1, 0.3))
    .add(box(0.04, 0.075, 0.06), Slot.Skin, M(-0.18, 0.17, 0))
    .add(box(0.04, 0.075, 0.06), Slot.Skin, M(0.18, 0.17, 0))
    .add(box(0.042, 0.058, 0.03), Slot.Fixed, M(-0.07, 0.205, 0.175), EYE)
    .add(box(0.042, 0.058, 0.03), Slot.Fixed, M(0.07, 0.205, 0.175), EYE)
    .add(box(0.07, 0.018, 0.03), Slot.Hair, M(-0.07, 0.258, 0.178, 1, 1, 1, 0, 0, 0.12))
    .add(box(0.07, 0.018, 0.03), Slot.Hair, M(0.07, 0.258, 0.178, 1, 1, 1, 0, 0, -0.12))
    .add(box(0.08, 0.016, 0.02), Slot.Fixed, M(0, 0.085, 0.178), 0x8a4a42)
    .build()
    .scale(HEAD, HEAD, HEAD);
}

/** Hair or headwear, pivot at the neck joint (rides on the head). */
export function hairGeometry(kind: HairKind) {
  const k = new Kit();
  const cap = (slot: Slot) => k.add(dome(0.214, 0.5, 10, 4), slot, M(0, 0.2, -0.01, 0.95, 0.95, 1.02, -0.22));
  switch (kind) {
    case 'short':
      cap(Slot.Hair);
      k.add(box(0.3, 0.12, 0.08), Slot.Hair, M(0, 0.16, -0.15, 1, 1, 1, 0.25));
      break;
    case 'long':
      cap(Slot.Hair);
      k.add(box(0.38, 0.34, 0.1), Slot.Hair, M(0, 0.06, -0.12, 1, 1, 1, 0.08));
      k.add(box(0.06, 0.26, 0.18), Slot.Hair, M(-0.18, 0.1, -0.01));
      k.add(box(0.06, 0.26, 0.18), Slot.Hair, M(0.18, 0.1, -0.01));
      break;
    case 'bun':
      cap(Slot.Hair);
      k.add(new THREE.IcosahedronGeometry(0.095, 0), Slot.Hair, M(0, 0.39, -0.1));
      break;
    case 'cap':
      k.add(dome(0.222, 0.5, 10, 3), Slot.Accent, M(0, 0.22, -0.005, 0.96, 0.8, 1.02));
      k.add(box(0.27, 0.025, 0.17), Slot.Accent, M(0, 0.235, 0.24, 1, 1, 1, -0.12));
      k.add(box(0.3, 0.1, 0.07), Slot.Hair, M(0, 0.14, -0.16, 1, 1, 1, 0.25));
      break;
    case 'beanie':
      k.add(dome(0.222, 0.5, 10, 4), Slot.Accent, M(0, 0.2, -0.01, 0.96, 1.15, 1.02, -0.1));
      k.add(cyl(0.215, 0.215, 0.06, 10), Slot.Accent, M(0, 0.22, -0.01, 0.97, 1, 1.03, -0.1));
      k.add(new THREE.IcosahedronGeometry(0.05, 0), Slot.Shirt, M(0, 0.47, -0.05));
      break;
    case 'bald':
      // a horseshoe of hair around the back of the head
      k.add(new THREE.CylinderGeometry(0.192, 0.185, 0.09, 9, 1, true, Math.PI / 2 + 0.35, Math.PI - 0.7), Slot.Hair, M(0, 0.17, -0.005, 0.95, 1, 1));
      break;
  }
  return k.build().scale(HEAD, HEAD, HEAD);
}

// ------------------------------------------------------------------ looks
const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
const ACCENTS = ['#2f3a56', '#d94f3d', '#f0c24b', '#e9e2d6', '#3a3540', '#47b38f', '#8a5bd1', '#c7713e', '#5c7fa8'];
const SHOES = ['#2b2733', '#2b2733', '#f2efe9', '#6b4a35', '#c94a3d', '#3d4a6b'];
const COATS = ['#4a4e58', '#7a5b45', '#2f3a56', '#a8865c', '#5a6650', '#8c3b3b', '#2b2733'];

/** Clothes and haircut that go with a look's hat. */
export function randomOutfit(hat: Look['hat']): Outfit {
  const r = Math.random();
  const body: BodyKind = r < 0.55 ? 'tee' : r < 0.8 ? 'coat' : 'dress';
  const hair: HairKind =
    hat === 'cap' ? 'cap' : hat === 'beanie' ? 'beanie' : hat === 'bun' ? 'bun' : body === 'dress' ? pick(['long', 'long', 'short'] as const) : pick(['short', 'short', 'long', 'bald'] as const);
  return {
    body,
    hair,
    accent: pick(ACCENTS),
    shoes: pick(SHOES),
    longSleeves: body === 'coat' || Math.random() < 0.35,
    shorts: body === 'tee' && Math.random() < 0.18,
    bag: Math.random() < 0.22,
    build: 0.92 + Math.random() * 0.18,
  };
}

/** Coats wear the coat colour as their "shirt". */
export function coatColor() {
  return pick(COATS);
}

/** The outfit of a look (looks made before outfits existed get one from the hat). */
export function outfitOf(look: Look): Outfit {
  return (look.outfit ??= randomOutfit(look.hat));
}

// ------------------------------------------------------------------ colours
const tmp = new THREE.Color();
/** Slot colours of a look, linear RGB: [skin, hair, shirt, pants, accent, shoe] + sleeve/shorts flags. */
export function slotColors(look: Look) {
  const o = outfitOf(look);
  const c = (s: string) => tmp.set(s).toArray() as [number, number, number];
  return {
    skin: c(look.skin),
    hair: c(look.hair),
    shirt: c(look.shirt),
    pants: c(look.pants),
    accent: c(o.accent),
    shoe: c(o.shoes),
    sleeve: o.longSleeves ? 1 : 0,
    shorts: o.shorts ? 1 : 0,
  };
}

/** Bakes a look into a part's vertex colours (for single figures). */
export function bake(geo: THREE.BufferGeometry, look: Look) {
  const s = slotColors(look);
  const slot = geo.getAttribute('slot');
  const col = geo.getAttribute('color') as THREE.BufferAttribute;
  for (let i = 0; i < slot.count; i++) {
    let c: [number, number, number] | null = null;
    switch (slot.getX(i)) {
      case Slot.Skin: c = s.skin; break;
      case Slot.Hair: c = s.hair; break;
      case Slot.Shirt: c = s.shirt; break;
      case Slot.Pants: c = s.pants; break;
      case Slot.Accent: c = s.accent; break;
      case Slot.Shoe: c = s.shoe; break;
      case Slot.Forearm: c = s.sleeve ? s.shirt : s.skin; break;
      case Slot.Shin: c = s.shorts ? s.skin : s.pants; break;
    }
    if (c) col.setXYZ(i, c[0], c[1], c[2]);
  }
  col.needsUpdate = true;
  return geo;
}

// ------------------------------------------------------------------ materials
/** Plain material for baked figures. */
export const bakedPersonMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });

/**
 * Material for the instanced crowd: per-instance colours (iSkin, iHair, iShirt.rgb +
 * long-sleeve flag in .w, iPants.rgb + shorts flag in .w, iAccent, iShoe) chosen by
 * the vertex's slot.
 */
export function crowdMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float slot;
attribute vec3 iSkin;
attribute vec3 iHair;
attribute vec4 iShirt;
attribute vec4 iPants;
attribute vec3 iAccent;
attribute vec3 iShoe;`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
{
  vec3 c = vColor.rgb;
  int s = int(slot + 0.5);
  if (s == 1) c = iSkin;
  else if (s == 2) c = iHair;
  else if (s == 3) c = iShirt.rgb;
  else if (s == 4) c = iPants.rgb;
  else if (s == 5) c = iAccent;
  else if (s == 6) c = iShoe;
  else if (s == 7) c = mix(iSkin, iShirt.rgb, iShirt.w);
  else if (s == 8) c = mix(iPants.rgb, iSkin, iPants.w);
  vColor.rgb = c;
}`,
      );
  };
  m.customProgramCacheKey = () => 'crowd-person';
  return m;
}

/** Adds the per-instance colour attributes a crowd part needs. */
export function addCrowdAttributes(geo: THREE.BufferGeometry, count: number) {
  const a = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(count * n), n);
  geo.setAttribute('iSkin', a(3));
  geo.setAttribute('iHair', a(3));
  geo.setAttribute('iShirt', a(4));
  geo.setAttribute('iPants', a(4));
  geo.setAttribute('iAccent', a(3));
  geo.setAttribute('iShoe', a(3));
  return geo;
}

/** Writes a look into instance `i` of a crowd part. */
export function setCrowdColors(geo: THREE.BufferGeometry, i: number, s: ReturnType<typeof slotColors>) {
  const set = (name: string, v: number[]) => (geo.getAttribute(name) as THREE.InstancedBufferAttribute).array.set(v, i * v.length);
  set('iSkin', s.skin);
  set('iHair', s.hair);
  set('iShirt', [...s.shirt, s.sleeve]);
  set('iPants', [...s.pants, s.shorts]);
  set('iAccent', s.accent);
  set('iShoe', s.shoe);
}
