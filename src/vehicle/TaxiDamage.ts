import * as THREE from 'three';
import { damageConfig as cfg } from '../config/damage';
import type { TaxiMesh } from './taxiMesh';

interface Part {
  mesh: THREE.Mesh;
  base: Float32Array; // original vertex positions (geometry space)
  offset: Float32Array; // accumulated dent per vertex
  origin: THREE.Vector3; // mesh position in body space
}

interface Loose {
  mesh: THREE.Mesh;
  side: 'front' | 'rear';
  state: 'on' | 'hanging' | 'off';
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  t: number;
}

const BODY_CENTER_Y = -0.05;

/**
 * Visible crash damage on the taxi: vertex dents where it was hit (flat-shaded, so the
 * low-poly look stays crisp), headlights/taillights that break, bumpers that first hang
 * and then fall off, a tilted roof sign, and dark smoke from the hood when it is wrecked.
 * Purely visual; everything resets with a new round.
 */
export class TaxiDamage {
  /** 0 = new, 1 = wreck */
  level = 0;
  private parts: Part[] = [];
  private loose: Loose[] = [];
  private lights: { mesh: THREE.Mesh; front: boolean; x: number; mat: THREE.Material; broken: boolean }[] = [];
  private brokenMat = new THREE.MeshLambertMaterial({ color: 0x3a3540, flatShading: true });
  private sign: THREE.Mesh | null = null;
  private signRot = new THREE.Euler();
  private smoke: Smoke;
  private regions = { front: 0, rear: 0, left: 0, right: 0 };
  private v = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private hit = new THREE.Vector3();

  private half = new THREE.Vector3(0.93, 0.42, 2.22);

  constructor(
    private mesh: TaxiMesh,
    scene: THREE.Scene,
  ) {
    this.smoke = new Smoke(scene);
    this.bind(mesh);
  }

  /** (Re)scan a body for dentable parts, lights, bumpers and the roof sign (vehicle swap). */
  bind(mesh: TaxiMesh, half?: [number, number, number]) {
    for (const l of this.loose) if (l.mesh.parent && l.mesh.parent !== this.mesh.body) l.mesh.parent.remove(l.mesh);
    this.mesh = mesh;
    this.parts = [];
    this.loose = [];
    this.lights = [];
    this.sign = null;
    this.level = 0;
    this.regions = { front: 0, rear: 0, left: 0, right: 0 };
    if (half) this.half.set(...half);
    for (const child of mesh.body.children) {
      if (!(child instanceof THREE.Mesh) || child.userData.noDent) continue;
      const g = child.geometry as THREE.BufferGeometry;
      const box = g.boundingBox ?? (g.computeBoundingBox(), g.boundingBox!);
      const size = box.getSize(this.v);
      const pos = child.position;
      // small boxes at the very front/back = lights; long chrome boxes = bumpers
      if (size.x > 1.8 && size.y < 0.2 && Math.abs(pos.z) > 2) {
        this.loose.push({
          mesh: child,
          side: pos.z < 0 ? 'front' : 'rear',
          state: 'on',
          basePos: pos.clone(),
          baseRot: child.rotation.clone(),
          vel: new THREE.Vector3(),
          spin: new THREE.Vector3(),
          t: 0,
        });
        continue;
      }
      if (size.x < 0.35 && size.z < 0.08 && Math.abs(pos.x) > 0.4 && Math.abs(pos.z) > 2) {
        this.lights.push({ mesh: child, front: pos.z < 0, x: pos.x, mat: child.material as THREE.Material, broken: false });
        continue;
      }
      // roof sign: the highest part
      if (child.userData.sign) {
        // re-centre so it tilts about its own base, not the car origin
        const c = box.getCenter(new THREE.Vector3());
        c.y = box.min.y;
        g.translate(-c.x, -c.y, -c.z);
        child.position.add(c);
        this.sign = child;
      }
      const base = Float32Array.from(g.attributes.position.array as ArrayLike<number>);
      this.parts.push({ mesh: child, base, offset: new Float32Array(base.length), origin: pos.clone() });
    }
  }

  reset() {
    this.level = 0;
    this.regions = { front: 0, rear: 0, left: 0, right: 0 };
    for (const p of this.parts) {
      p.offset.fill(0);
      const attr = p.mesh.geometry.attributes.position as THREE.BufferAttribute;
      (attr.array as Float32Array).set(p.base);
      attr.needsUpdate = true;
      p.mesh.geometry.computeVertexNormals();
    }
    for (const l of this.loose) {
      if (l.mesh.parent !== this.mesh.body) this.mesh.body.add(l.mesh);
      l.mesh.position.copy(l.basePos);
      l.mesh.rotation.copy(l.baseRot);
      l.state = 'on';
    }
    for (const l of this.lights) {
      l.mesh.material = l.mat;
      l.broken = false;
    }
    this.sign?.rotation.set(0, 0, 0);
    this.signRot.set(0, 0, 0);
  }

  /**
   * @param localNormal unit vector in taxi body space pointing from the taxi towards what it hit
   * @param deltaV taxi velocity change of the impact (m/s)
   */
  impact(localNormal: THREE.Vector3, deltaV: number) {
    const depth = Math.min(cfg.maxDentPerHit, (deltaV - cfg.minDeltaV) * cfg.dentPerDeltaV);
    if (depth <= 0) return;
    // point on the body box surface in the hit direction
    const n = this.dir.copy(localNormal);
    n.y *= 0.4;
    n.normalize();
    const tx = Math.abs(n.x) > 1e-4 ? this.half.x / Math.abs(n.x) : Infinity;
    const ty = Math.abs(n.y) > 1e-4 ? this.half.y / Math.abs(n.y) : Infinity;
    const tz = Math.abs(n.z) > 1e-4 ? this.half.z / Math.abs(n.z) : Infinity;
    const tHit = Math.min(tx, ty, tz);
    this.hit.copy(n).multiplyScalar(tHit);
    this.hit.y += BODY_CENTER_Y;
    const radius = cfg.dentRadius * (0.8 + depth * 2);

    for (const p of this.parts) {
      const attr = p.mesh.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      let touched = false;
      for (let i = 0; i < arr.length; i += 3) {
        const x = p.base[i] + p.offset[i] + p.origin.x;
        const y = p.base[i + 1] + p.offset[i + 1] + p.origin.y;
        const z = p.base[i + 2] + p.offset[i + 2] + p.origin.z;
        const d2 = (x - this.hit.x) ** 2 + (y - this.hit.y) ** 2 + (z - this.hit.z) ** 2;
        const f = Math.exp(-d2 / (radius * radius));
        if (f < 0.02) continue;
        // deterministic crumple per position so duplicated face vertices stay welded
        const h = Math.sin(p.base[i] * 91.3 + p.base[i + 1] * 47.1 + p.base[i + 2] * 13.7) * 0.5 + 0.5;
        const k = depth * f * (0.6 + 0.8 * h);
        let ox = p.offset[i] - n.x * k;
        let oy = p.offset[i + 1] - n.y * k - k * 0.25 * h;
        let oz = p.offset[i + 2] - n.z * k;
        const len = Math.hypot(ox, oy, oz);
        if (len > cfg.maxDent) {
          const s = cfg.maxDent / len;
          ox *= s;
          oy *= s;
          oz *= s;
        }
        p.offset[i] = ox;
        p.offset[i + 1] = oy;
        p.offset[i + 2] = oz;
        arr[i] = p.base[i] + ox;
        arr[i + 1] = p.base[i + 1] + oy;
        arr[i + 2] = p.base[i + 2] + oz;
        touched = true;
      }
      if (touched) {
        attr.needsUpdate = true;
        p.mesh.geometry.computeVertexNormals();
      }
    }

    // regions, lights, bumpers, sign
    const amount = depth / cfg.maxDentPerHit;
    if (n.z < -0.5) this.regions.front += amount;
    if (n.z > 0.5) this.regions.rear += amount;
    if (n.x < -0.5) this.regions.left += amount;
    if (n.x > 0.5) this.regions.right += amount;
    for (const l of this.lights) {
      if (l.broken) continue;
      const facing = l.front ? n.z < -0.4 : n.z > 0.4;
      const sideOk = Math.abs(n.x) < 0.5 || Math.sign(n.x) === Math.sign(l.x);
      if (facing && sideOk && amount > 0.35 && Math.random() < 0.4 + amount * 0.5) {
        l.mesh.material = this.brokenMat;
        l.broken = true;
      }
    }
    for (const b of this.loose) {
      const r = b.side === 'front' ? this.regions.front : this.regions.rear;
      if (b.state === 'on' && r > cfg.bumperHangAt) {
        b.state = 'hanging';
        const end = Math.random() < 0.5 ? -1 : 1;
        b.mesh.rotation.z = end * 0.28;
        b.mesh.position.y = b.basePos.y - 0.12;
        b.mesh.position.x = b.basePos.x + end * 0.08;
      } else if (b.state === 'hanging' && r > cfg.bumperOffAt) this.dropBumper(b);
    }
    if (this.sign) {
      this.signRot.z = THREE.MathUtils.clamp(this.signRot.z + (Math.random() - 0.5) * amount * 0.5, -0.35, 0.35);
      this.signRot.x = THREE.MathUtils.clamp(this.signRot.x + (Math.random() - 0.5) * amount * 0.3, -0.25, 0.25);
      this.sign.rotation.copy(this.signRot);
    }
    this.level = Math.min(1, this.level + amount * cfg.levelPerHit);
  }

  private dropBumper(b: Loose) {
    b.state = 'off';
    b.t = 0;
    const scene = this.mesh.root.parent;
    if (!scene) return;
    // move to world space, keep current transform
    b.mesh.updateWorldMatrix(true, false);
    const m = b.mesh.matrixWorld.clone();
    scene.add(b.mesh);
    m.decompose(b.mesh.position, b.mesh.quaternion, b.mesh.scale);
    b.vel.set((Math.random() - 0.5) * 2, 2.5, (Math.random() - 0.5) * 2);
    b.spin.set(Math.random() * 4, Math.random() * 2, Math.random() * 6);
  }

  update(dt: number, carVel: THREE.Vector3) {
    // hanging bumpers wobble
    for (const b of this.loose) {
      b.t += dt;
      if (b.state === 'hanging') {
        b.mesh.rotation.x = Math.sin(b.t * 9) * 0.05;
      } else if (b.state === 'off') {
        if (b.mesh.position.y > 0.08) {
          b.vel.y -= 9.8 * dt;
          b.mesh.position.addScaledVector(b.vel, dt);
          b.mesh.rotation.x += b.spin.x * dt;
          b.mesh.rotation.z += b.spin.z * dt;
          if (b.mesh.position.y <= 0.08) {
            b.mesh.position.y = 0.08;
            b.mesh.rotation.set(0, b.mesh.rotation.y + b.spin.y, 0);
          }
        }
      }
    }
    // hood smoke when badly damaged
    if (this.level > cfg.smokeFrom || this.regions.front > cfg.bumperOffAt) {
      this.v.set(0, 0.25, -1.7);
      this.mesh.body.localToWorld(this.v);
      const k = Math.max(this.level - cfg.smokeFrom, 0.15) / (1 - cfg.smokeFrom);
      this.smoke.emit(this.v, carVel, dt, k);
    }
    this.smoke.update(dt);
  }
}

/** Dark low-poly smoke puffs (instanced, shrink instead of fading). */
class Smoke {
  private mesh: THREE.InstancedMesh;
  private n = 40;
  private pos: THREE.Vector3[] = [];
  private vel: THREE.Vector3[] = [];
  private life: number[] = [];
  private max: number[] = [];
  private next = 0;
  private acc = 0;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.3, 0),
      new THREE.MeshLambertMaterial({ color: 0x77727c, flatShading: true }),
      this.n,
    );
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < this.n; i++) {
      this.pos.push(new THREE.Vector3());
      this.vel.push(new THREE.Vector3());
      this.life.push(0);
      this.max.push(1);
      this.mesh.setMatrixAt(i, this.m4.makeScale(0, 0, 0));
    }
    scene.add(this.mesh);
  }

  emit(at: THREE.Vector3, carVel: THREE.Vector3, dt: number, k: number) {
    this.acc += dt * (2 + k * 6);
    while (this.acc >= 1) {
      this.acc -= 1;
      const i = this.next;
      this.next = (this.next + 1) % this.n;
      this.pos[i].copy(at).add(this.s.set((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4));
      this.vel[i].copy(carVel).multiplyScalar(0.3).add(this.s.set((Math.random() - 0.5) * 0.4, 1.2 + Math.random() * 0.8, (Math.random() - 0.5) * 0.4));
      this.max[i] = 0.7 + Math.random() * 0.5;
      this.life[i] = this.max[i];
    }
  }

  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const a = 1 - this.life[i] / this.max[i]; // 0 → 1
      this.pos[i].addScaledVector(this.vel[i], dt);
      this.vel[i].multiplyScalar(Math.exp(-dt * 1.5));
      const size = this.life[i] <= 0 ? 0 : (0.35 + a * 1.1) * Math.min(1, (1 - a) * 2.5);
      this.q.setFromEuler(new THREE.Euler(a * 3 + i, a * 2, 0));
      this.m4.compose(this.pos[i], this.q, this.s.setScalar(size));
      this.mesh.setMatrixAt(i, this.m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
