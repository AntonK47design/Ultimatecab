import * as THREE from 'three';
import { palette } from '../config/palette';
import type { Wish } from '../config/rules';
import { drawWishIcon, type Look } from '../ui/icons';
import { Merger } from '../world/Merger';

const SKINS = ['#f2d0b1', '#e0b08a', '#c68a62', '#9a6444', '#6e4630', '#f6dcc4'];
const HAIRS = ['#2b2420', '#5a3a26', '#a8722f', '#d9b25f', '#7b2f2f', '#3d3d47', '#e8e2d6'];
const SHIRTS = ['#3b7dd8', '#e85d75', '#47b38f', '#f0a23b', '#8a5bd1', '#e9e2d6', '#2f8f9d', '#d94f3d'];
const PANTS = ['#2f3a56', '#4a4e58', '#6b5a48', '#2b2733', '#5c6b7a'];
const HATS: Look['hat'][] = ['none', 'none', 'cap', 'beanie', 'bun'];

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];

/** Wish-specific looks: grey-haired grandpa with a low voice, tourists in caps. */
export function lookFor(wish: Wish): Look {
  const l = randomLook();
  if (wish === 'grandpa') return { ...l, hair: '#d9d6cf', hat: 'none', pants: '#5b5470', voicePitch: 95 + Math.random() * 30 };
  if (wish === 'tourist') return { ...l, hat: 'cap', shirt: pick(['#ff8a3d', '#1fd1c1', '#ff3d7f', '#8ec5f2']) };
  return l;
}

export function randomLook(): Look {
  return {
    skin: pick(SKINS),
    hair: pick(HAIRS),
    shirt: pick(SHIRTS),
    pants: pick(PANTS),
    hat: pick(HATS),
    voicePitch: 150 + Math.random() * 170,
  };
}

const flat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

/**
 * Low-poly figure: one merged body (legs, torso, big head, hair/hat) plus two arms
 * on shoulder pivots for waving/cheering, a blob shadow and a floating marker
 * (wish symbol + ride distance in blocks).
 */
export class Passenger {
  readonly root = new THREE.Group();
  readonly look: Look;
  private armL = new THREE.Group();
  private armR = new THREE.Group();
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
    const m = new Merger();
    const c = (s: string) => new THREE.Color(s);
    // legs, torso, neck, head (big), eyes
    m.box(0.16, 0.42, 0.18, -0.1, 0.21, 0, c(look.pants));
    m.box(0.16, 0.42, 0.18, 0.1, 0.21, 0, c(look.pants));
    m.box(0.46, 0.5, 0.28, 0, 0.66, 0, c(look.shirt));
    m.add(new THREE.IcosahedronGeometry(0.27, 0), c(look.skin), new THREE.Matrix4().makeTranslation(0, 1.16, 0));
    m.box(0.06, 0.08, 0.04, -0.09, 1.18, 0.24, 0x2b2733);
    m.box(0.06, 0.08, 0.04, 0.09, 1.18, 0.24, 0x2b2733);
    const hair = c(look.hair);
    switch (look.hat) {
      case 'cap':
        m.box(0.5, 0.14, 0.5, 0, 1.38, 0, hair);
        m.box(0.36, 0.05, 0.26, 0, 1.33, 0.32, hair);
        break;
      case 'beanie':
        m.add(new THREE.SphereGeometry(0.29, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), hair, new THREE.Matrix4().makeTranslation(0, 1.25, 0));
        break;
      case 'bun':
        m.box(0.5, 0.16, 0.5, 0, 1.36, -0.02, hair);
        m.add(new THREE.IcosahedronGeometry(0.12, 0), hair, new THREE.Matrix4().makeTranslation(0, 1.5, -0.1));
        break;
      default:
        m.box(0.52, 0.14, 0.5, 0, 1.37, -0.02, hair);
    }
    this.figure.add(m.build(flat)!);

    for (const [arm, x] of [[this.armL, -0.29], [this.armR, 0.29]] as [THREE.Group, number][]) {
      arm.position.set(x, 0.86, 0);
      const am = new Merger();
      am.box(0.13, 0.44, 0.14, 0, -0.2, 0, c(look.shirt));
      am.box(0.12, 0.1, 0.12, 0, -0.45, 0, c(look.skin));
      arm.add(am.build(flat)!);
      this.figure.add(arm);
    }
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

  update(dt: number, cameraPos: THREE.Vector3, taxiDist: number) {
    this.t += dt;
    this.modeTime += dt;
    const fig = this.figure;
    switch (this.mode) {
      case 'idle':
      case 'wave': {
        this.mode = taxiDist < 45 ? 'wave' : 'idle';
        fig.position.y = Math.abs(Math.sin(this.t * 2)) * 0.03;
        if (this.mode === 'wave') {
          this.armR.rotation.z = 2.6 + Math.sin(this.t * 10) * 0.45;
          this.armL.rotation.z = -0.15;
          fig.position.y = Math.abs(Math.sin(this.t * 6)) * 0.08;
        } else {
          this.armR.rotation.z = 0.12;
          this.armL.rotation.z = -0.12;
        }
        break;
      }
      case 'board': {
        const k = Math.min(1, this.modeTime / this.boardDur);
        const e = k * k * (3 - 2 * k);
        this.root.position.lerpVectors(this.boardFrom, this.boardTo, e * this.boardReach);
        if (this.boardReach < 1) {
          // no door: the old hop into the car
          this.root.position.y = this.boardFrom.y + Math.sin(k * Math.PI) * 0.6;
          this.root.scale.setScalar(1 - k * 0.9);
          this.armR.rotation.z = 2.8;
          this.armL.rotation.z = -2.8;
        } else {
          // brisk walk to the open door, then duck in
          const duck = Math.max(0, (k - 0.72) / 0.28);
          fig.position.y = Math.abs(Math.sin(this.modeTime * 13)) * 0.07 * (1 - duck);
          this.root.scale.set(1 - duck * 0.5, 1 - duck * 0.85, 1 - duck * 0.5);
          this.armR.rotation.z = Math.sin(this.modeTime * 13) * 0.6;
          this.armL.rotation.z = -Math.sin(this.modeTime * 13) * 0.6;
        }
        if (k >= 1) {
          this.root.visible = false;
          this.done = true;
        }
        break;
      }
      case 'cheer': {
        const hop = Math.abs(Math.sin(this.modeTime * 9)) * 0.35;
        fig.position.y = hop;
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
        fig.position.y = Math.abs(Math.sin(this.modeTime * 10)) * 0.06;
        this.armR.rotation.z = Math.sin(this.modeTime * 10) * 0.5;
        this.armL.rotation.z = -Math.sin(this.modeTime * 10) * 0.5;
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
