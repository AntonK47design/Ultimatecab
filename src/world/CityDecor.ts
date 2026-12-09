import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { decorConfig as cfg } from '../config/decor';
import { cityConfig } from '../config/city';
import { Merger } from './Merger';

/** A building facade that faces a street. */
export interface Face {
  /** outward normal (x, z), axis aligned */
  n: [number, number];
  /** wall coordinate along the normal axis */
  c: number;
  /** span along the facade (x for z-facing walls, z for x-facing walls) */
  t0: number;
  t1: number;
  y0: number;
  h: number;
  glass: boolean;
}

export type ColliderFn = (w: number, h: number, d: number, x: number, y: number, z: number, rotY: number) => void;

/** Fictional shop names (no real brands). */
const SHOPS = ['DELI', 'PIZZA', 'BAGELS', 'LAUNDROMAT', 'HARDWARE', 'DINER', 'BOOKS', 'COFFEE', 'FLOWERS', 'TAILOR', 'SHOES', 'RECORDS', 'NOODLES', 'GROCERY', 'BAKERY', 'TOYS'];
const BLADES = ['HOTEL', 'BAR', 'JAZZ', 'PAWN', 'CAFE', 'GYM', 'INN', 'TATTOO', 'BOWL', 'OPEN'];
const SIGN_COLORS: [string, string][] = [
  ['#c8324a', '#fff3d6'],
  ['#2b2733', '#ffc21a'],
  ['#1f6f6a', '#ffffff'],
  ['#f2e6cf', '#9c2f3f'],
  ['#3b4f8c', '#ffe9a8'],
  ['#ff3d7f', '#ffffff'],
  ['#e8b13a', '#2b2733'],
  ['#5a3f6e', '#ffd3a8'],
];

const ADS = 6;

/**
 * New-York street dressing on the city's facades: zig-zag fire escapes, shop signs and
 * vertical blade signs, sidewalk sheds with pipe scaffolding, and a "Times Square"
 * crossing with huge animated billboards and scrolling news tickers.
 * Metal/wood goes into the city's static layer; signs are merged per render chunk; one mesh for the screens.
 */
export class CityDecor {
  private signs = new Merger('keep', cityConfig.chunkSize);
  /** sidewalk sheds / scaffolds (ambience: construction noise) */
  readonly scaffoldSpots: THREE.Vector3[] = [];
  private screens: THREE.BufferGeometry[] = [];
  private screenMat: THREE.ShaderMaterial;
  private q = new THREE.Quaternion();
  private qz = new THREE.Quaternion();
  private Y = new THREE.Vector3(0, 1, 0);
  private Z = new THREE.Vector3(0, 0, 1);
  private scaffolds = 0;

  /**
   * @param metal shared flat-shaded vertex-colour merger (the city's static layer: same material, fewer draw calls)
   */
  constructor(
    private rand: () => number,
    private collider: ColliderFn,
    private metal: Merger,
  ) {
    this.screenMat = billboardMaterial();
  }

  // ---------------------------------------------------------------- helpers
  private rotY(f: Face) {
    return Math.atan2(f.n[0], f.n[1]);
  }

  /** World position of facade coordinates: t along the wall, y up, d out of the wall. */
  private pos(f: Face, t: number, y: number, d: number) {
    return f.n[0] !== 0 ? new THREE.Vector3(f.c + f.n[0] * d, y, t) : new THREE.Vector3(t, y, f.c + f.n[1] * d);
  }

  /** Matrix with local X along the wall, local Z out of the wall; optional tilt about Z, extra yaw. */
  private mat(f: Face, t: number, y: number, d: number, tilt = 0, yaw = 0) {
    this.q.setFromAxisAngle(this.Y, this.rotY(f) + yaw);
    if (tilt) this.q.multiply(this.qz.setFromAxisAngle(this.Z, tilt));
    return new THREE.Matrix4().compose(this.pos(f, t, y, d), this.q, new THREE.Vector3(1, 1, 1));
  }

  /** Local X of the facade frame points along +t or −t depending on the wall side. */
  private tSign(f: Face) {
    // rotY maps local X to (cos, 0, −sin): along x for z-walls, along z for x-walls
    const r = this.rotY(f);
    return f.n[0] !== 0 ? -Math.sin(r) : Math.cos(r);
  }

  private box(f: Face, w: number, h: number, d: number, t: number, y: number, out: number, color: number, tilt = 0) {
    this.metal.add(new THREE.BoxGeometry(w, h, d), color, this.mat(f, t, y, out, tilt));
  }

  // ---------------------------------------------------------------- facades
  facade(f: Face, timesSquare: { x: number; z: number } | null) {
    const len = f.t1 - f.t0;
    if (len < 5) return;
    let usedGround = false;
    const screens = timesSquare ? this.billboards(f, timesSquare) : false;
    usedGround = screens;
    if (!usedGround && this.scaffolds < cfg.maxScaffolds && len > 12 && this.rand() < cfg.scaffoldChance) {
      this.scaffold(f);
      usedGround = true;
    }
    if (!usedGround && this.rand() < cfg.shopSignChance) this.shopSign(f);
    if (!screens && f.h > 11 && this.rand() < (timesSquare ? 0.8 : cfg.bladeSignChance)) this.bladeSign(f);
    if (!f.glass && f.h >= 14 && len > 8 && this.rand() < cfg.fireEscapeChance) this.fireEscape(f);
  }

  private fireEscape(f: Face) {
    const W = 3.6;
    const D = 1.3;
    const t = f.t0 + 2.5 + this.rand() * (f.t1 - f.t0 - 5);
    const col = 0x2c2a33;
    const s = this.tSign(f);
    let dir = 1;
    const top = f.y0 + f.h - 3;
    let first = true;
    for (let y = f.y0 + 6.6; y < top; y += 3.6) {
      this.box(f, W, 0.08, D, t, y, D / 2, col);
      this.box(f, W, 0.05, 0.05, t, y + 0.95, D, col); // top rail
      this.box(f, W, 0.04, 0.04, t, y + 0.5, D, col); // mid rail
      for (const e of [-1, 1]) {
        this.box(f, 0.05, 0.05, D, t + e * s * W * 0.5, y + 0.95, D / 2, col);
        this.box(f, 0.05, 0.95, 0.05, t + e * s * W * 0.5, y + 0.48, D, col);
      }
      // stairs up to the next landing, alternating direction
      if (y + 3.6 < top) {
        const run = W - 0.9;
        const tilt = Math.atan2(3.6, run) * dir;
        this.box(f, Math.hypot(run, 3.6), 0.07, 0.62, t, y + 1.8, D * 0.55, col, tilt);
        dir = -dir;
      }
      if (first) {
        // drop ladder towards the sidewalk
        const lt = t + s * (W / 2 - 0.45);
        for (const e of [-0.24, 0.24]) this.box(f, 0.05, 2.6, 0.05, lt + s * e, y - 1.3, D - 0.15, col);
        for (let r = 0.3; r < 2.6; r += 0.4) this.box(f, 0.5, 0.04, 0.04, lt, y - r, D - 0.15, col);
        first = false;
      }
    }
  }

  private shopSign(f: Face) {
    const len = f.t1 - f.t0;
    const W = Math.min(len - 1.5, 3.5 + this.rand() * 4);
    const t = f.t0 + 0.75 + W / 2 + this.rand() * (len - 1.5 - W);
    const y = f.y0 + 4.15;
    const tile = Math.floor(this.rand() * SHOPS.length);
    this.box(f, W + 0.2, 1.0, 0.18, t, y, 0.09, 0x2b2733);
    const g = new THREE.PlaneGeometry(W, 0.82);
    remapUV(g, hTile(tile));
    this.signs.add(g, 0xffffff, this.mat(f, t, y, 0.19));
  }

  private bladeSign(f: Face) {
    const len = f.t1 - f.t0;
    const t = f.t0 + 1 + this.rand() * (len - 2);
    const y = f.y0 + 6.4 + this.rand() * 2;
    const tile = Math.floor(this.rand() * BLADES.length);
    const H = 2.8;
    const Wd = 1.05;
    const out = 0.35 + Wd / 2;
    // bracket + frame
    this.box(f, 0.08, 0.08, out + Wd / 2, t, y + H / 2 + 0.1, (out + Wd / 2) / 2, 0x2c2a33);
    this.box(f, 0.12, H + 0.16, Wd + 0.16, t, y, out, 0x2b2733);
    for (const side of [1, -1]) {
      const g = new THREE.PlaneGeometry(Wd, H);
      remapUV(g, vTile(tile));
      // the panel faces along the wall (±t), both sides
      this.signs.add(g, 0xffffff, this.mat(f, t + side * 0.065 * this.tSign(f), y, out, 0, side * Math.PI / 2));
    }
  }

  /** NY sidewalk shed (green plywood deck on posts), often with pipe scaffolding up the facade. */
  private scaffold(f: Face) {
    this.scaffolds++;
    this.scaffoldSpots.push(this.pos(f, (f.t0 + f.t1) / 2, 0, 2));
    const len = f.t1 - f.t0;
    const L = Math.min(len - 1, 10 + this.rand() * 8);
    const t = f.t0 + 0.5 + L / 2 + this.rand() * (len - 1 - L);
    const s = this.tSign(f);
    const green = 0x3d5e45;
    const y0 = f.y0;
    const H = 3.3;
    const D = 2.75;
    const n = Math.max(2, Math.round(L / 2.4));
    for (let k = 0; k <= n; k++) {
      const tk = t + s * (-L / 2 + (k * L) / n);
      for (const d of [0.25, D - 0.1]) this.box(f, 0.14, H, 0.14, tk, y0 + H / 2, d, green);
      const p = this.pos(f, tk, y0 + H / 2, D - 0.1);
      this.collider(0.3, H, 0.3, p.x, p.y, p.z, this.rotY(f));
    }
    this.box(f, L + 0.3, 0.28, D + 0.2, t, y0 + H + 0.14, D / 2, green);
    this.box(f, L + 0.3, 0.7, 0.06, t, y0 + H + 0.55, D + 0.08, green);
    this.box(f, L, 0.12, 0.08, t, y0 + H - 0.4, D - 0.1, 0xffc21a); // safety stripe
    if (this.rand() < 0.65 && f.h > 9) {
      // pipe scaffolding with planks and a blue tarp here and there
      const top = Math.min(f.y0 + f.h - 1, y0 + 18);
      const metal = 0x9aa3ad;
      for (let k = 0; k <= n; k++) {
        const tk = t + s * (-L / 2 + (k * L) / n);
        for (const d of [0.35, 1.35]) this.box(f, 0.07, top - (y0 + H), 0.07, tk, (top + y0 + H) / 2, d, metal);
      }
      for (let y = y0 + H + 2; y < top; y += 2) {
        for (const d of [0.35, 1.35]) this.box(f, L, 0.06, 0.06, t, y, d, metal);
        this.box(f, L, 0.06, 0.9, t, y - 0.05, 0.85, 0xb08f5a);
        if (this.rand() < 0.3) this.box(f, L, 1.8, 0.03, t, y + 0.9, 1.42, 0x4f7f9a);
      }
    }
  }

  /** Times Square: stacked giant screens and a ticker on facades at the corner. Returns true if placed. */
  private billboards(f: Face, ts: { x: number; z: number }) {
    // the facade must face a road that passes through the crossing ...
    const wallToRoad = f.n[0] !== 0 ? Math.abs(f.c - ts.x) : Math.abs(f.c - ts.z);
    if (wallToRoad > 12) return false;
    // ... and reach close to it
    const tc = f.n[0] !== 0 ? ts.z : ts.x;
    const near = Math.abs(f.t0 - tc) < Math.abs(f.t1 - tc) ? f.t0 : f.t1;
    if (Math.abs(near - tc) > 14) return false;
    const inward = near === f.t0 ? 1 : -1;
    const len = f.t1 - f.t0;
    const bw = Math.min(13, len - 0.6);
    const t = near + inward * (0.3 + bw / 2);
    // ticker band along the corner
    this.screen(f, t, f.y0 + 4.3, bw, 1.1, 1, this.rand());
    this.box(f, bw + 0.3, 1.4, 0.3, t, f.y0 + 4.3, 0.15, 0x1a1820);
    let y = f.y0 + 6;
    let w = bw;
    for (let k = 0; k < 3; k++) {
      const h = Math.min(w * 0.5, f.y0 + f.h - 1 - y);
      if (h < 3) break;
      this.box(f, w + 0.5, h + 0.5, 0.3, near + inward * (0.3 + w / 2), y + h / 2, 0.15, 0x1a1820);
      this.screen(f, near + inward * (0.3 + w / 2), y + h / 2, w, h, 0, this.rand());
      y += h + 1.2;
      w = Math.max(6, w * (0.65 + this.rand() * 0.3));
    }
    return true;
  }

  private screen(f: Face, t: number, y: number, w: number, h: number, kind: number, seed: number) {
    const g = new THREE.PlaneGeometry(w, h);
    g.applyMatrix4(this.mat(f, t, y, 0.32));
    const n = g.getAttribute('position').count;
    const info = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) info.set([kind, seed, w], i * 3);
    g.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
    g.deleteAttribute('normal');
    this.screens.push(g);
  }

  // ------------------------------------------------------------------ build
  build(scene: THREE.Scene) {
    const atlas = signAtlas();
    scene.add(
      this.signs.buildChunks(
        new THREE.MeshLambertMaterial({ map: atlas, emissive: 0xffffff, emissiveMap: atlas, emissiveIntensity: 0.45, side: THREE.DoubleSide }),
      ),
    );
    if (this.screens.length) {
      const g = mergeGeometries(this.screens, false)!;
      this.screens.forEach((s) => s.dispose());
      const m = new THREE.Mesh(g, this.screenMat);
      scene.add(m);
    }
  }

  update(dt: number) {
    this.screenMat.uniforms.uTime.value += dt;
  }
}

// -------------------------------------------------------------- textures
function hTile(k: number) {
  const col = k % 2;
  const row = Math.floor(k / 2);
  return { u0: col * 0.5, u1: col * 0.5 + 0.5, v0: 1 - (row * 96 + 96) / 1024, v1: 1 - (row * 96) / 1024 };
}

function vTile(k: number) {
  return { u0: (k * 96) / 1024, u1: (k * 96 + 96) / 1024, v0: 0, v1: 0.25 };
}

function remapUV(g: THREE.BufferGeometry, r: { u0: number; u1: number; v0: number; v1: number }) {
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, r.u0 + uv.getX(i) * (r.u1 - r.u0), r.v0 + uv.getY(i) * (r.v1 - r.v0));
}

function fitText(g: CanvasRenderingContext2D, text: string, maxW: number, size: number) {
  g.font = `900 ${size}px Nunito, sans-serif`;
  const w = g.measureText(text).width;
  if (w > maxW) g.font = `900 ${Math.floor((size * maxW) / w)}px Nunito, sans-serif`;
}

/** Shop signs (16 horizontal tiles) and blade signs (10 vertical tiles) in one 1024² atlas. */
function signAtlas() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  SHOPS.forEach((name, k) => {
    const x = (k % 2) * 512;
    const y = Math.floor(k / 2) * 96;
    const [bg, fg] = SIGN_COLORS[k % SIGN_COLORS.length];
    g.fillStyle = bg;
    g.fillRect(x, y, 512, 96);
    g.strokeStyle = fg;
    g.lineWidth = 5;
    g.strokeRect(x + 8, y + 8, 496, 80);
    g.fillStyle = fg;
    fitText(g, name, 440, 64);
    g.fillText(name, x + 256, y + 52);
  });
  BLADES.forEach((name, k) => {
    const x = k * 96;
    const y = 768;
    const [bg, fg] = SIGN_COLORS[(k + 3) % SIGN_COLORS.length];
    g.fillStyle = bg;
    g.fillRect(x, y, 96, 256);
    // marquee bulbs
    g.fillStyle = '#ffe9a8';
    for (let b = 0; b < 8; b++) {
      g.beginPath();
      g.arc(x + 8, y + 16 + b * 32, 4, 0, Math.PI * 2);
      g.arc(x + 88, y + 16 + b * 32, 4, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = fg;
    const letters = name.split('');
    const step = Math.min(44, 220 / letters.length);
    letters.forEach((ch, i) => {
      g.font = `900 ${Math.min(44, step + 4)}px Nunito, sans-serif`;
      g.fillText(ch, x + 48, y + 128 + (i - (letters.length - 1) / 2) * step + 3);
    });
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Six fictional ads (512×256 each) and two news-ticker strips (1024×128) in one atlas. */
function adAtlas() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const ad = (k: number, draw: (x: number, y: number) => void) => {
    const x = (k % 2) * 512;
    const y = Math.floor(k / 2) * 256;
    g.save();
    g.beginPath();
    g.rect(x, y, 512, 256);
    g.clip();
    draw(x, y);
    g.restore();
  };
  const grad = (x: number, y: number, a: string, b: string) => {
    const l = g.createLinearGradient(x, y, x + 512, y + 256);
    l.addColorStop(0, a);
    l.addColorStop(1, b);
    g.fillStyle = l;
    g.fillRect(x, y, 512, 256);
  };
  const text = (s: string, x: number, y: number, size: number, color: string, maxW = 460) => {
    g.fillStyle = color;
    fitText(g, s, maxW, size);
    g.fillText(s, x, y);
  };
  ad(0, (x, y) => {
    grad(x, y, '#ffc21a', '#ff9d1a');
    g.fillStyle = '#2b2733';
    g.fillRect(x + 300, y + 120, 170, 60);
    g.fillRect(x + 335, y + 88, 100, 40);
    g.fillStyle = '#ffc21a';
    g.fillRect(x + 345, y + 96, 80, 26);
    text('TAXI', x + 150, y + 90, 80, '#ff3d7f', 260);
    text('MAYHEM', x + 150, y + 170, 70, '#2b2733', 260);
  });
  ad(1, (x, y) => {
    grad(x, y, '#3b2a6e', '#8a5bd1');
    g.fillStyle = '#ffe9a8';
    g.beginPath();
    g.arc(x + 400, y + 128, 80, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#5a3f9e';
    g.beginPath();
    g.arc(x + 430, y + 110, 70, 0, Math.PI * 2);
    g.fill();
    text('MOON SODA', x + 190, y + 110, 72, '#ffffff', 320);
    text('tastes like midnight', x + 190, y + 175, 30, '#ffe9a8', 320);
  });
  ad(2, (x, y) => {
    grad(x, y, '#e8323f', '#a3122a');
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(x + 400, y + 150, 80, 0, Math.PI);
    g.fill();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 8;
    for (const o of [-30, 0, 30]) {
      g.beginPath();
      g.moveTo(x + 400 + o, y + 120);
      g.bezierCurveTo(x + 380 + o, y + 90, x + 420 + o, y + 70, x + 400 + o, y + 40);
      g.stroke();
    }
    text('SUPER', x + 170, y + 90, 80, '#ffe9a8', 300);
    text('NOODLE', x + 170, y + 170, 80, '#ffffff', 300);
  });
  ad(3, (x, y) => {
    grad(x, y, '#1fd1c1', '#0f7f9a');
    text('BIG CITY', x + 256, y + 80, 70, '#ffffff');
    text('SALE -50%', x + 256, y + 170, 100, '#ffe14d');
  });
  ad(4, (x, y) => {
    grad(x, y, '#ff8a5b', '#5b7fd1');
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(x + 320, y + 150);
    g.lineTo(x + 480, y + 100);
    g.lineTo(x + 470, y + 120);
    g.lineTo(x + 330, y + 160);
    g.fill();
    g.fillRect(x + 390, y + 90, 14, 70);
    text('SKY AIR', x + 170, y + 100, 80, '#ffffff', 300);
    text('fly tonight', x + 170, y + 170, 40, '#fff3d6', 300);
  });
  ad(5, (x, y) => {
    g.fillStyle = '#15121c';
    g.fillRect(x, y, 512, 256);
    g.fillStyle = '#ffe9a8';
    for (let b = 0; b < 16; b++) {
      g.beginPath();
      g.arc(x + 20 + b * 31.5, y + 16, 6, 0, Math.PI * 2);
      g.arc(x + 20 + b * 31.5, y + 240, 6, 0, Math.PI * 2);
      g.fill();
    }
    text('STAR CAT', x + 256, y + 105, 96, '#ff3d7f');
    text('THE MUSICAL', x + 256, y + 180, 44, '#ffe9a8');
  });
  // tickers
  const tickers = [
    '  ★ BREAKING: TAXI SETS NEW CROSSTOWN RECORD  ★ WEATHER: SUNNY 24°C  ★ CAKE SURVIVES WILD RIDE  ',
    '  ★ HOT DOGS $1 TODAY ONLY  ★ STAR CAT – NOW PLAYING  ★ MOON SODA – TASTES LIKE MIDNIGHT  ',
  ];
  tickers.forEach((s, k) => {
    const y = 768 + k * 128;
    g.fillStyle = '#0d0b12';
    g.fillRect(0, y, 1024, 128);
    g.fillStyle = k ? '#ffc21a' : '#ff5a8a';
    g.font = '900 64px Nunito, sans-serif';
    g.textAlign = 'left';
    let w = g.measureText(s).width;
    const scale = 1024 / w;
    g.save();
    g.translate(0, y + 68);
    g.scale(scale, 1);
    g.fillText(s, 0, 0);
    g.restore();
    w = 0;
    g.textAlign = 'center';
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function billboardMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: adAtlas() }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 aInfo;
      varying vec2 vUv;
      varying vec3 vInfo;
      void main() {
        vUv = uv;
        vInfo = aInfo;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vInfo;
      void main() {
        vec3 col;
        if (vInfo.x < 0.5) {
          // giant screen: cycles through the ads, quick wipe between them
          float tt = uTime / 5.0 + vInfo.y * 13.0;
          float idx = mod(floor(tt), ${ADS}.0);
          float k = fract(tt);
          float c = mod(idx, 2.0);
          float r = floor(idx / 2.0);
          vec2 a = vec2((c + vUv.x) * 0.5, 1.0 - (r + 1.0) * 0.25 + vUv.y * 0.25);
          col = texture2D(uMap, a).rgb;
          float wipe = smoothstep(0.0, 0.06, k) * (1.0 - smoothstep(0.94, 1.0, k));
          col *= 0.25 + 0.75 * wipe;
          col *= 0.92 + 0.08 * sin(uTime * 3.0 + vUv.y * 40.0);
        } else {
          // ticker: scrolls sideways, about 1 tile per 8 m of screen
          float row = floor(mod(vInfo.y * 7.0, 2.0));
          float u = fract(vUv.x * vInfo.z / 9.0 + uTime * 0.07 + vInfo.y);
          col = texture2D(uMap, vec2(u, 0.25 - (row + 1.0) * 0.125 + vUv.y * 0.125)).rgb;
        }
        // LED grain
        vec2 px = fract(gl_FragCoord.xy / 3.0);
        col *= 0.85 + 0.15 * step(0.34, px.x) * step(0.34, px.y);
        gl_FragColor = vec4(col * 1.15, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
