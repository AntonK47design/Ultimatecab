import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { palette } from '../config/palette';
import { Merger } from './Merger';
import { GROUP_PROP, tagCollider } from './physics';

/** Muted car colours: the city stays calmer than the taxi (art direction). */
const CAR_COLORS = [0x8e9bab, 0x6f7f95, 0xb7b2a8, 0x9c6b6b, 0x6f8f7c, 0xd6d2c8, 0x5d6170, 0xa58e6e];

export interface Car {
  body: RAPIER.RigidBody;
  halfLength: number;
  index: number;
}

/**
 * Parked cars along the curbs: heavy dynamic bodies (they can be shoved),
 * drawn as one InstancedMesh plus one instanced blob shadow.
 */
export class ParkedCars {
  readonly cars: Car[] = [];
  private pending: { pos: THREE.Vector3; yaw: number; color: number }[] = [];
  private mesh!: THREE.InstancedMesh;
  private shadow!: THREE.InstancedMesh;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3(1, 1, 1);
  private flatQ = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(
    private world: RAPIER.World,
    private scene: THREE.Scene,
  ) {}

  add(x: number, z: number, yaw: number, r: number) {
    this.pending.push({ pos: new THREE.Vector3(x, 0.62, z), yaw, color: CAR_COLORS[Math.floor(r * CAR_COLORS.length) % CAR_COLORS.length] });
  }

  /** Create bodies and the instanced meshes once all cars are placed. */
  finish() {
    const n = this.pending.length;
    this.mesh = new THREE.InstancedMesh(carGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), Math.max(1, n));
    this.shadow = new THREE.InstancedMesh(shadowGeometry(), shadowMaterial(), Math.max(1, n));
    this.shadow.renderOrder = 1;
    const color = new THREE.Color();
    this.pending.forEach((c, i) => {
      const q = new THREE.Quaternion().setFromAxisAngle(this.up, c.yaw);
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(c.pos.x, c.pos.y, c.pos.z)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
          .setLinearDamping(0.8)
          .setAngularDamping(1.5),
      );
      const col = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.86, 0.6, 2.05).setMass(1100).setFriction(0.9).setRestitution(0.1).setCollisionGroups(GROUP_PROP),
        body,
      );
      tagCollider(col, { material: 'metal', isCar: true });
      body.sleep();
      this.cars.push({ body, halfLength: 2.05, index: i });
      this.mesh.setColorAt(i, color.setHex(c.color));
      this.writeMatrix(i, c.pos, q);
    });
    this.mesh.count = n;
    this.shadow.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.scene.add(this.mesh, this.shadow);
    this.pending = [];
  }

  private writeMatrix(i: number, pos: THREE.Vector3, q: THREE.Quaternion) {
    this.m4.compose(pos, q, this.s);
    this.mesh.setMatrixAt(i, this.m4);
    // shadow: flat on the ground, yaw only
    const yaw = 2 * Math.atan2(q.y, q.w);
    this.flatQ.setFromAxisAngle(this.up, yaw);
    this.p.set(pos.x, 0.02, pos.z);
    this.m4.compose(this.p, this.flatQ, this.s);
    this.shadow.setMatrixAt(i, this.m4);
  }

  sync() {
    let dirty = false;
    for (const c of this.cars) {
      if (c.body.isSleeping()) continue;
      const t = c.body.translation();
      const r = c.body.rotation();
      this.q.set(r.x, r.y, r.z, r.w);
      this.writeMatrix(c.index, new THREE.Vector3(t.x, t.y, t.z), this.q);
      dirty = true;
    }
    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.shadow.instanceMatrix.needsUpdate = true;
    }
  }
}

/** Generic low-poly sedan; white body parts get tinted by the instance colour. */
export function carGeometry() {
  const m = new Merger();
  const white = 0xffffff;
  const dark = 0x2d3346;
  const tire = palette.tire;
  m.box(1.72, 0.62, 4.1, 0, -0.18, 0, white);
  const cabin = new ConvexGeometry(
    [
      [0.8, 0.12, -0.9], [-0.8, 0.12, -0.9], [0.8, 0.12, 1.1], [-0.8, 0.12, 1.1],
      [0.68, 0.6, -0.45], [-0.68, 0.6, -0.45], [0.68, 0.6, 0.85], [-0.68, 0.6, 0.85],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  );
  m.add(cabin, dark);
  m.box(1.38, 0.08, 1.26, 0, 0.62, 0.2, white);
  for (const [x, z] of [[-0.82, -1.35], [0.82, -1.35], [-0.82, 1.3], [0.82, 1.3]]) {
    const g = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 7);
    g.rotateZ(Math.PI / 2);
    m.add(g, tire, new THREE.Matrix4().makeTranslation(x, -0.26, z));
  }
  m.box(1.6, 0.12, 0.08, 0, -0.1, -2.06, 0xfff2c8);
  m.box(1.6, 0.12, 0.08, 0, -0.1, 2.06, 0xc94a4a);
  return m.build(new THREE.MeshBasicMaterial())!.geometry;
}

export function shadowGeometry() {
  const g = new THREE.PlaneGeometry(2.3, 4.8);
  g.rotateX(-Math.PI / 2);
  return g;
}

export function shadowMaterial() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 6, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,0.6)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, color: palette.shadow });
}
