import * as THREE from 'three';
import { cityConfig as cfg } from '../config/city';
import { minimapConfig as M } from '../config/minimap';
import type { City } from '../world/City';
import { bendConfig, bump, overpassConfig, roundaboutConfig } from '../world/RoadFeatures';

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
  private pulse = 1;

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
      g.fillRect(0, px(city.half + 4.5), size, size);
    }
    // roads: every edge of the network as a thick line
    const net = city.net;
    g.strokeStyle = COLORS.road;
    g.lineCap = 'square';
    g.lineJoin = 'round';
    for (const e of net.edges) {
      g.lineWidth = e.width * S;
      g.beginPath();
      for (const p of e.pts) g.lineTo(px(p.x), px(p.y));
      g.stroke();
    }
    // blocks on top (grid blocks keep their rounded corners)
    const fill: Record<string, string> = { park: COLORS.park, plaza: COLORS.plaza, site: COLORS.yard, yard: COLORS.yard, water: COLORS.water };
    for (const b of net.blocks) {
      // road under a rounded corner
      g.fillStyle = COLORS.road;
      g.beginPath();
      for (const p of b.poly) g.lineTo(px(p.x), px(p.y));
      g.fill();
      g.fillStyle = fill[b.kind] ?? COLORS.block;
      g.beginPath();
      if (b.cell) {
        const [x0, z0] = [Math.min(...b.poly.map((p) => p.x)), Math.min(...b.poly.map((p) => p.y))];
        const [x1, z1] = [Math.max(...b.poly.map((p) => p.x)), Math.max(...b.poly.map((p) => p.y))];
        g.roundRect(px(x0), px(z0), (x1 - x0) * S, (z1 - z0) * S, city.roads.blockCorners(b.cell[0], b.cell[1]).map((r) => Math.max(3, r) * S));
      } else for (const p of b.poly) g.lineTo(px(p.x), px(p.y));
      g.fill();
    }
    // medians: an island in the middle of the road, between the node clearances
    for (const e of net.edges) {
      if (!e.median) continue;
      const s0 = net.nodes[e.a].r;
      const span = e.len - s0 - net.nodes[e.b].r;
      const w = (t: number) => Math.max(0, bendConfig.medianSwing * bump(t) - bendConfig.medianGap);
      const side = (sgn: number) => {
        const out: [number, number][] = [];
        const p = new THREE.Vector2();
        const d = new THREE.Vector2();
        for (let k = 0; k <= 18; k++) {
          const t = k / 18;
          net.at(e, s0 + t * span, p, d);
          out.push([p.x - d.y * w(t) * sgn, p.y + d.x * w(t) * sgn]);
        }
        return out;
      };
      g.fillStyle = COLORS.park;
      g.beginPath();
      for (const [x, z] of side(1)) g.lineTo(px(x), px(z));
      for (const [x, z] of side(-1).reverse()) g.lineTo(px(x), px(z));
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
    for (const n of city.net.nodes) {
      if (n.kind !== 'roundabout') continue;
      g.fillStyle = COLORS.block;
      g.beginPath();
      g.arc(px(n.x), px(n.z), roundaboutConfig.apron * S, 0, Math.PI * 2);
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
    // while the tutorial shows it big in the middle: draw it sharp at that size, dots pulsing
    const intro = this.canvas.classList.contains('intro');
    const zoom = intro ? Number(this.canvas.style.getPropertyValue('--intro-s')) || 1 : 1;
    this.pulse = intro ? 1 + 0.3 * Math.max(0, Math.sin(performance.now() / 160)) : 1;
    const dpr = Math.min(2, window.devicePixelRatio || 1) * Math.min(zoom, 2);
    const W = Math.round(css * dpr);
    // check both: a fresh canvas is 300 × 150, so a 300 px wide map would keep the 150 px height
    if (this.canvas.width !== W || this.canvas.height !== W) this.canvas.width = this.canvas.height = W;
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
    const r = W * 0.04 * this.pulse;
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
      g.arc(R + x, R + y, W * 0.05 * this.pulse, 0, Math.PI * 2);
    }
    g.stroke();
    g.fill();
    g.restore();
  }
}
