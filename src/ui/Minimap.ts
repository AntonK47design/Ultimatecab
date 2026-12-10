import * as THREE from 'three';
import { cityConfig as cfg } from '../config/city';
import { minimapConfig as M } from '../config/minimap';
import type { City } from '../world/City';
import { harborQuay } from '../world/DistrictDress';
import { bendConfig, bump, overpassConfig, roundaboutConfig, type RoadSeg } from '../world/RoadFeatures';

type Marker = { pos: THREE.Vector3; kind: 'passenger' | 'destination' };

const COLORS = {
  outside: '#2b2733',
  block: '#8f8a99',
  park: '#5fae54',
  plaza: '#c9b99f',
  yard: '#a39b8f',
  road: '#e9e6ef',
  bridge: '#c9c2d8',
  water: '#3f8fc4',
  passenger: '#1fd1c1',
  destination: '#ff3d7f',
  sight: '#ffd84a',
  taxi: '#ffc21a',
  ink: '#2b2733',
};

const has = (list: [number, number][] | undefined, i: number, j: number) => !!list?.some(([a, b]) => a === i && b === j);

/**
 * Round minimap in the top-left corner: the road grid around the taxi, turned so the driving
 * direction points up, with the target (waiting passenger or destination) as a dot – pinned to the
 * rim with a pointer when it is off the map.
 */
export class Minimap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  /** the whole district drawn once, `S` px per metre */
  private base: HTMLCanvasElement | null = null;
  private baseHalf = 0;
  private dir = new THREE.Vector3();

  constructor(parent: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'hud-minimap';
    parent.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
  }

  /** Draw the district once (called when a city is built). */
  setCity(city: City) {
    const S = M.basePxPerMetre;
    const half = city.half + M.margin;
    this.baseHalf = half;
    const size = Math.ceil(half * 2 * S);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    const px = (v: number) => (v + half) * S;
    g.fillStyle = COLORS.outside;
    g.fillRect(0, 0, size, size);
    if (city.district.theme === 'harbor') {
      // the harbour opens to the water past the southern quay
      g.fillStyle = COLORS.water;
      g.fillRect(0, px(city.half + 2 + harborQuay), size, size);
    }
    // roads: the whole grid area, blocks are painted on top
    g.fillStyle = COLORS.road;
    const r0 = city.roadCoord(0) - cfg.roadWidth / 2;
    const r1 = city.roadCoord(cfg.blocks) + cfg.roadWidth / 2;
    g.fillRect(px(r0), px(r0), (r1 - r0) * S, (r1 - r0) * S);
    const D = city.district;
    const B = cfg.blockSize;
    for (let i = 0; i < cfg.blocks; i++) {
      for (let j = 0; j < cfg.blocks; j++) {
        g.fillStyle = has(D.parkBlocks, i, j)
          ? COLORS.park
          : has(D.plazaBlocks, i, j)
            ? COLORS.plaza
            : has(D.constructionBlocks, i, j) || has(D.yardBlocks, i, j)
              ? COLORS.yard
              : COLORS.block;
        const cx = city.blockCenter(i);
        const cz = city.blockCenter(j);
        g.beginPath();
        g.roundRect(px(cx - B / 2), px(cz - B / 2), B * S, B * S, city.roads.blockCorners(i, j).map((r) => Math.max(3, r) * S));
        g.fill();
      }
    }
    // bends: blocks grow / give way, the road swings; medians: an island in the middle
    const sectionPts = (sg: RoadSeg, lat: (t: number) => number, n = 18) => {
      const out: [number, number][] = [];
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const a = city.roadCoord(sg.seg) + cfg.roadWidth / 2 + t * B;
        const c = city.roadCoord(sg.k) + lat(t);
        out.push(sg.road === 'x' ? [a, c] : [c, a]);
      }
      return out;
    };
    for (const b of city.roads.bends) {
      g.fillStyle = COLORS.block;
      g.beginPath();
      // the whole swung strip in block colour first (covers the bulge), then the road over it
      for (const [x, z] of sectionPts(b, (t) => -cfg.roadWidth / 2 - 1 + Math.min(0, b.amp) * bump(t))) g.lineTo(px(x), px(z));
      for (const [x, z] of sectionPts(b, (t) => cfg.roadWidth / 2 + 1 + Math.max(0, b.amp) * bump(t)).reverse()) g.lineTo(px(x), px(z));
      g.fill();
      g.fillStyle = COLORS.road;
      g.beginPath();
      for (const [x, z] of sectionPts(b, (t) => -cfg.roadWidth / 2 + b.amp * bump(t))) g.lineTo(px(x), px(z));
      for (const [x, z] of sectionPts(b, (t) => cfg.roadWidth / 2 + b.amp * bump(t)).reverse()) g.lineTo(px(x), px(z));
      g.fill();
    }
    for (const m of city.roads.medians) {
      const w = (t: number) => Math.max(0, bendConfig.medianSwing * bump(t) - bendConfig.medianGap);
      g.fillStyle = COLORS.park;
      g.beginPath();
      for (const [x, z] of sectionPts(m, (t) => -w(t))) g.lineTo(px(x), px(z));
      for (const [x, z] of sectionPts(m, (t) => w(t)).reverse()) g.lineTo(px(x), px(z));
      g.fill();
    }
    // overpasses: the raised road drawn over the crossing, edged dark
    for (const o of city.roads.overpasses) {
      const L = overpassConfig.rampEnd * 2;
      const Wd = cfg.roadWidth;
      const [w, h] = o.axis === 'x' ? [L, Wd] : [Wd, L];
      g.fillStyle = COLORS.bridge;
      g.fillRect(px(o.x - w / 2), px(o.z - h / 2), w * S, h * S);
      g.strokeStyle = COLORS.ink;
      g.lineWidth = 1.2 * S;
      g.strokeRect(px(o.x - w / 2), px(o.z - h / 2), w * S, h * S);
    }
    // roundabouts: the island in the middle of the crossing
    for (const [i, j] of city.roads.roundabouts) {
      g.fillStyle = COLORS.block;
      g.beginPath();
      g.arc(px(city.roadCoord(i)), px(city.roadCoord(j)), roundaboutConfig.apron * S, 0, Math.PI * 2);
      g.fill();
    }
    this.base = c;
  }

  clear() {
    this.base = null;
  }

  update(taxiPos: THREE.Vector3, camera: THREE.Camera, target: Marker | null, sight: THREE.Vector3 | null = null, waiting: THREE.Vector3[] = []) {
    const css = this.canvas.clientWidth;
    if (!css || !this.base) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.round(css * dpr);
    if (this.canvas.width !== W) this.canvas.width = this.canvas.height = W;
    const g = this.ctx;
    const R = W / 2;
    const k = R / M.radius; // px per metre on screen
    camera.getWorldDirection(this.dir);
    // turn the map so the camera's view direction points up
    const theta = Math.atan2(-this.dir.x, -this.dir.z);

    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath();
    g.arc(R, R, R, 0, Math.PI * 2);
    g.clip();
    g.translate(R, R);
    g.rotate(theta);
    const s = k / M.basePxPerMetre;
    g.scale(s, s);
    g.drawImage(this.base, -(taxiPos.x + this.baseHalf) * M.basePxPerMetre, -(taxiPos.z + this.baseHalf) * M.basePxPerMetre);
    g.restore();

    g.lineWidth = W * 0.02;
    g.strokeStyle = COLORS.ink;
    // the tourist's sight as a star, the target as a dot – pinned to the rim with a pointer when off the map
    // every passenger that can be picked up and lies on the map: a plain dot, no rim pointer
    for (const w of waiting) if (target?.pos !== w) this.dot(taxiPos, w, theta, k, W, COLORS.passenger);
    if (sight) this.marker(taxiPos, sight, theta, k, W, COLORS.sight, true);
    if (target) {
      const color = target.kind === 'passenger' ? COLORS.passenger : COLORS.destination;
      this.marker(taxiPos, target.pos, theta, k, W, color, false);
    }

    // the taxi in the middle, always pointing up
    const T = W * 0.06;
    g.beginPath();
    g.moveTo(R, R - T * 1.2);
    g.lineTo(R + T * 0.85, R + T);
    g.lineTo(R, R + T * 0.5);
    g.lineTo(R - T * 0.85, R + T);
    g.closePath();
    g.fillStyle = COLORS.taxi;
    g.stroke();
    g.fill();
  }

  private dot(from: THREE.Vector3, pos: THREE.Vector3, theta: number, k: number, W: number, color: string) {
    const dx = (pos.x - from.x) * k;
    const dz = (pos.z - from.z) * k;
    const c = Math.cos(theta);
    const sn = Math.sin(theta);
    const x = dx * c - dz * sn;
    const y = dx * sn + dz * c;
    const R = W / 2;
    const r = W * 0.04;
    if (Math.hypot(x, y) > R - r) return;
    const g = this.ctx;
    g.fillStyle = color;
    g.beginPath();
    g.arc(R + x, R + y, r, 0, Math.PI * 2);
    g.stroke();
    g.fill();
  }

  private marker(from: THREE.Vector3, pos: THREE.Vector3, theta: number, k: number, W: number, color: string, star: boolean) {
    const g = this.ctx;
    const R = W / 2;
    const dx = (pos.x - from.x) * k;
    const dz = (pos.z - from.z) * k;
    const c = Math.cos(theta);
    const sn = Math.sin(theta);
    let x = dx * c - dz * sn;
    let y = dx * sn + dz * c;
    const d = Math.hypot(x, y);
    const rim = R - W * 0.08;
    g.fillStyle = color;
    g.save();
    if (d > rim) {
      x = (x / d) * rim;
      y = (y / d) * rim;
      const L = W * (star ? 0.06 : 0.075);
      g.translate(R + x, R + y);
      g.rotate(Math.atan2(y, x));
      g.beginPath();
      g.moveTo(L, 0);
      g.lineTo(-L * 0.7, L * 0.75);
      g.lineTo(-L * 0.7, -L * 0.75);
      g.closePath();
    } else if (star) {
      const o = W * 0.075;
      g.translate(R + x, R + y);
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? o * 0.45 : o;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
    } else {
      g.beginPath();
      g.arc(R + x, R + y, W * 0.05, 0, Math.PI * 2);
    }
    g.stroke();
    g.fill();
    g.restore();
  }
}
