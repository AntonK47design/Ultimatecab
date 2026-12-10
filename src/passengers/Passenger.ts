import * as THREE from 'three';
import { palette } from '../config/palette';
import type { Wish } from '../config/rules';
import { drawWishIcon, type Look } from '../ui/icons';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  armGeometry,
  bagGeometry,
  bake,
  bakedPersonMaterial,
  coatColor,
  hairGeometry,
  headGeometry,
  legGeometry,
  outfitOf,
  randomOutfit,
  RIG,
  torsoGeometry,
  type BodyKind,
  type HairKind,
} from '../world/personKit';

const SKINS = ['#f2d0b1', '#e0b08a', '#c68a62', '#9a6444', '#6e4630', '#f6dcc4'];
const HAIRS = ['#2b2420', '#5a3a26', '#a8722f', '#d9b25f', '#7b2f2f', '#3d3d47', '#e8e2d6'];
const SHIRTS = ['#3b7dd8', '#e85d75', '#47b38f', '#f0a23b', '#8a5bd1', '#e9e2d6', '#2f8f9d', '#d94f3d', '#f2efe9', '#5f6b7a'];
const PANTS = ['#2f3a56', '#4a4e58', '#6b5a48', '#2b2733', '#5c6b7a', '#3e5f8a', '#c9b48f'];
const HATS: Look['hat'][] = ['none', 'none', 'none', 'cap', 'beanie', 'bun'];

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

/** Wish-specific looks: grey-haired grandpa in a coat with a low voice, tourists in caps with a backpack. */
export function lookFor(wish: Wish): Look {
  const l = randomLook();
  if (wish === 'grandpa') {
    const outfit = { ...randomOutfit('none'), body: 'coat' as const, hair: pick(['short', 'bald'] as const), longSleeves: true, shorts: false };
    return { ...l, hair: '#d9d6cf', hat: 'none', shirt: coatColor(), pants: '#5b5470', outfit, voicePitch: 95 + Math.random() * 30 };
  }
  if (wish === 'tourist') {
    const outfit = { ...randomOutfit('cap'), body: 'tee' as const, bag: true, shorts: Math.random() < 0.6, longSleeves: false, shoes: '#f2efe9' };
    return { ...l, hat: 'cap', shirt: pick(['#ff8a3d', '#1fd1c1', '#ff3d7f', '#8ec5f2']), pants: pick(['#c9b48f', '#5c6b7a']), outfit };
  }
  return l;
}

export function randomLook(): Look {
  const hat = pick(HATS);
  const outfit = randomOutfit(hat);
  const skin = pick(SKINS);
  return {
    skin,
    hair: pick(HAIRS),
    shirt: outfit.body === 'coat' ? coatColor() : pick(SHIRTS),
    pants: outfit.body === 'dress' ? pick(['#2b2733', '#3a3540', skin]) : pick(PANTS),
    hat,
    voicePitch: 150 + Math.random() * 170,
    outfit,
  };
}

/** Rigid parts of a figure, each on its own pivot (shared with the sidewalk crowd). */
const shared = {
  leg: legGeometry(),
  arm: armGeometry(),
  head: headGeometry(),
  bag: bagGeometry(),
  torso: new Map<BodyKind, THREE.BufferGeometry>(),
  hair: new Map<HairKind, THREE.BufferGeometry>(),
};
/** Arms and legs: no shadow of their own (the body casts one, the blob lies under them). */
const limb = (geo: THREE.BufferGeometry, look: Look) => {
  const m = new THREE.Mesh(bake(geo.clone(), look), bakedPersonMaterial);
  m.userData.noCast = true;
  return m;
};

/**
 * Low-poly figure: hips with torso, head and two arms on their joints, two legs,
 * a blob shadow and a floating marker (wish symbol + ride distance in blocks).
 */
export class Passenger {
  readonly root = new THREE.Group();
  readonly look: Look;
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private hips = new THREE.Group();
  private figure = new THREE.Group();
  private marker: THREE.Sprite;
  private markerTex: THREE.CanvasTexture;
  private t = Math.random() * 10;
  mode: 'idle' | 'wave' | 'board' | 'cheer' | 'leave' = 'idle';
  private modeTime = 0;
  private boardFrom = new THREE.Vector3();
  private boardTo = new THREE.Vector3();
  private boardDur = 0.6;
  private boardReach = 0.85;
  done = false;

  constructor(
    readonly wish: Wish,
    readonly blocks: number,
    look = lookFor(wish),
  ) {
    this.look = look;
    const o = outfitOf(look);
    if (!shared.torso.has(o.body)) shared.torso.set(o.body, torsoGeometry(o.body));
    if (!shared.hair.has(o.hair)) shared.hair.set(o.hair, hairGeometry(o.hair));

    this.hips.position.y = RIG.hip;
    // torso, backpack, head and hair in one mesh: a figure costs 5 draw calls, not 8
    const upper = [shared.torso.get(o.body)!.clone().scale(o.build, 1, o.build)];
    if (o.bag) upper.push(shared.bag.clone().scale(o.build, 1, o.build));
    upper.push(shared.head.clone().translate(0, RIG.neckY, 0), shared.hair.get(o.hair)!.clone().translate(0, RIG.neckY, 0));
    const body = mergeGeometries(upper)!;
    upper.forEach((g) => g.dispose());
    this.hips.add(new THREE.Mesh(bake(body, look), bakedPersonMaterial));
    for (const [arm, x] of [[this.armL, -1], [this.armR, 1]] as [THREE.Group, number][]) {
      arm.position.set(x * RIG.shoulderX * o.build, RIG.shoulderY, 0);
      arm.add(limb(shared.arm, look));
      this.hips.add(arm);
    }
    for (const [leg, x] of [[this.legL, -1], [this.legR, 1]] as [THREE.Group, number][]) {
      leg.position.set(x * RIG.legX, RIG.hip, 0);
      leg.add(limb(shared.leg, look));
      this.figure.add(leg);
    }
    this.figure.add(this.hips);
    this.root.add(this.figure);

    // blob shadow
    const sh = new THREE.Mesh(new THREE.CircleGeometry(0.45, 10), new THREE.MeshBasicMaterial({ color: palette.shadow, transparent: true, opacity: 0.35, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.02;
    this.root.add(sh);

    // floating marker: wish symbol + blocks
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    this.markerTex = new THREE.CanvasTexture(canvas);
    this.markerTex.colorSpace = THREE.SRGBColorSpace;
    this.drawMarker(canvas);
    this.marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.markerTex, depthTest: false, transparent: true }));
    this.marker.position.y = 2.4;
    this.marker.renderOrder = 10;
    this.root.add(this.marker);
  }

  private drawMarker(canvas: HTMLCanvasElement) {
    const g = canvas.getContext('2d')!;
    g.clearRect(0, 0, 256, 128);
    // badge with a little pointer at the bottom (turquoise = passenger)
    g.fillStyle = '#1fd1c1';
    g.beginPath();
    g.roundRect(8, 8, 240, 96, 40);
    g.fill();
    g.beginPath();
    g.moveTo(112, 100);
    g.lineTo(128, 124);
    g.lineTo(144, 100);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(62, 56, 40, 0, Math.PI * 2);
    g.fill();
    drawWishIcon(g, this.wish, 30, 24, 64);
    g.fillStyle = '#2b2733';
    g.font = '900 64px Nunito, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(this.blocks), 156, 60);
    // block glyph
    g.fillRect(196, 44, 12, 12);
    g.fillRect(212, 44, 12, 12);
    g.fillRect(196, 60, 12, 12);
    g.fillRect(212, 60, 12, 12);
    this.markerTex.needsUpdate = true;
  }

  place(pos: THREE.Vector3, faceDir: THREE.Vector3) {
    this.root.position.copy(pos);
    this.root.rotation.y = Math.atan2(faceDir.x, faceDir.z);
  }

  setMarkerVisible(v: boolean) {
    this.marker.visible = v;
  }

  /**
   * Walk to the taxi and vanish into it.
   * @param to the open door (walk all the way and step in) or, without doors, the taxi centre (stop short and hop in)
   */
  board(to: THREE.Vector3, door = false) {
    this.mode = 'board';
    this.modeTime = 0;
    this.boardFrom.copy(this.root.position);
    this.boardTo.copy(to);
    this.boardTo.y = this.root.position.y;
    this.boardReach = door ? 1 : 0.85;
    const dist = Math.hypot(to.x - this.boardFrom.x, to.z - this.boardFrom.z) * this.boardReach;
    this.boardDur = door ? Math.min(1.1, Math.max(0.55, dist / 5.5)) : 0.6;
    this.root.rotation.y = Math.atan2(to.x - this.boardFrom.x, to.z - this.boardFrom.z);
    this.marker.visible = false;
  }

  /** Appear next to the taxi and cheer, then walk off and disappear. */
  cheer(at: THREE.Vector3, face: THREE.Vector3) {
    this.place(at, face);
    this.root.visible = true;
    this.root.scale.setScalar(1);
    this.marker.visible = false;
    this.mode = 'cheer';
    this.modeTime = 0;
  }

  /** Walk cycle: legs and arms swing, the body bobs and twists a little. */
  private stride(phase: number, amp: number) {
    const sw = Math.sin(phase) * amp;
    this.legL.rotation.x = sw;
    this.legR.rotation.x = -sw;
    this.armL.rotation.x = -sw * 0.8;
    this.armR.rotation.x = sw * 0.8;
    this.armL.rotation.z = -0.08;
    this.armR.rotation.z = 0.08;
    this.hips.rotation.y = sw * 0.12;
    this.hips.rotation.x = 0.06;
    this.figure.position.y = Math.abs(Math.cos(phase)) * 0.05 * amp * 1.6;
  }

  private standLegs() {
    this.legL.rotation.x = this.legR.rotation.x = 0;
    this.armL.rotation.x = this.armR.rotation.x = 0;
    this.hips.rotation.set(0, 0, 0);
  }

  update(dt: number, cameraPos: THREE.Vector3, taxiDist: number) {
    this.t += dt;
    this.modeTime += dt;
    const fig = this.figure;
    switch (this.mode) {
      case 'idle':
      case 'wave': {
        this.mode = taxiDist < 45 ? 'wave' : 'idle';
        this.standLegs();
        if (this.mode === 'wave') {
          // hail the cab: arm up and waving, bouncing on the toes, leaning towards the road
          this.armR.rotation.z = 2.6 + Math.sin(this.t * 10) * 0.45;
          this.armL.rotation.z = -0.15;
          this.hips.rotation.x = 0.08;
          this.hips.rotation.z = -0.06;
          fig.position.y = Math.abs(Math.sin(this.t * 6)) * 0.08;
        } else {
          // waiting: weight shifting from foot to foot, looking around
          const sway = Math.sin(this.t * 1.3);
          this.armR.rotation.z = 0.1;
          this.armL.rotation.z = -0.1;
          this.hips.rotation.z = sway * 0.03;
          this.legL.rotation.z = -0.03 + sway * 0.02;
          this.legR.rotation.z = 0.03 + sway * 0.02;
          fig.position.y = Math.abs(Math.sin(this.t * 1.3)) * 0.01;
        }
        break;
      }
      case 'board': {
        const k = Math.min(1, this.modeTime / this.boardDur);
        const e = k * k * (3 - 2 * k);
        this.root.position.lerpVectors(this.boardFrom, this.boardTo, e * this.boardReach);
        this.legL.rotation.z = this.legR.rotation.z = 0;
        if (this.boardReach < 1) {
          // no door: the old hop into the car
          this.standLegs();
          this.root.position.y = this.boardFrom.y + Math.sin(k * Math.PI) * 0.6;
          this.root.scale.setScalar(1 - k * 0.9);
          this.armR.rotation.z = 2.8;
          this.armL.rotation.z = -2.8;
        } else {
          // brisk walk to the open door, then duck in head first
          const duck = Math.max(0, (k - 0.72) / 0.28);
          this.stride(this.modeTime * 13, 0.55 * (1 - duck));
          this.hips.rotation.x = 0.06 + duck * 0.7;
          this.root.scale.set(1 - duck * 0.5, 1 - duck * 0.85, 1 - duck * 0.5);
        }
        if (k >= 1) {
          this.root.visible = false;
          this.done = true;
        }
        break;
      }
      case 'cheer': {
        const hop = Math.abs(Math.sin(this.modeTime * 9)) * 0.35;
        this.standLegs();
        fig.position.y = hop;
        // knees tuck on each jump
        this.legL.rotation.x = this.legR.rotation.x = -hop * 0.8;
        this.armR.rotation.z = 2.7 + Math.sin(this.modeTime * 14) * 0.25;
        this.armL.rotation.z = -2.7 - Math.sin(this.modeTime * 14) * 0.25;
        if (this.modeTime > 1.6) {
          this.mode = 'leave';
          this.modeTime = 0;
        }
        break;
      }
      case 'leave': {
        const k = Math.min(1, this.modeTime / 1.2);
        this.root.translateZ(dt * 2.2);
        this.stride(this.modeTime * 9, 0.5);
        this.root.scale.setScalar(1 - k);
        if (k >= 1) {
          this.root.visible = false;
          this.done = true;
        }
        break;
      }
    }
    // keep the marker readable from far away
    if (this.marker.visible) {
      const d = cameraPos.distanceTo(this.root.position);
      const s = Math.min(7, Math.max(1.3, d * 0.055));
      this.marker.scale.set(s, s * 0.5, 1);
      this.marker.position.y = 2.1 + s * 0.3 + Math.sin(this.t * 3) * 0.08;
    }
  }

  dispose() {
    this.root.removeFromParent();
    this.markerTex.dispose();
    (this.marker.material as THREE.SpriteMaterial).dispose();
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}
