import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { palette } from '../config/palette';
import { Merger } from './Merger';
import { GROUP_PROP, tagCollider, type ImpactMaterial } from './physics';

interface Prop {
  body: RAPIER.RigidBody;
  kind: Kind;
  slot: number;
}

type Kind = 'cone' | 'crate' | 'trash' | 'hydrant' | 'sign' | 'glass';

/**
 * Loose street furniture that flies away physically. Each kind is one merged,
 * vertex-coloured geometry drawn as an InstancedMesh (one draw call per kind).
 */
export class Props {
  private props: Prop[] = [];
  private geos = new Map<Kind, THREE.BufferGeometry>();
  private mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private glassMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.6 });
  private meshes = new Map<Kind, THREE.InstancedMesh>();
  private pending = new Map<Kind, THREE.Matrix4[]>();
  private m = new THREE.Matrix4();
  private one = new THREE.Vector3(1, 1, 1);

  constructor(
    private world: RAPIER.World,
    private scene: THREE.Scene,
  ) {}

  private geo(kind: Kind): THREE.BufferGeometry {
    let g = this.geos.get(kind);
    if (g) return g;
    const m = new Merger();
    const at = (x: number, y: number, z: number, rx = 0, rz = 0) =>
      new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, rz)), new THREE.Vector3(1, 1, 1));
    switch (kind) {
      case 'cone':
        m.add(new THREE.ConeGeometry(0.3, 0.75, 8), 0xff7a2f);
        m.add(new THREE.CylinderGeometry(0.17, 0.2, 0.12, 8), 0xffffff, at(0, 0.05, 0));
        m.box(0.6, 0.06, 0.6, 0, -0.36, 0, 0xff7a2f);
        break;
      case 'crate':
        m.box(1, 1, 1, 0, 0, 0, 0xc08a4e);
        m.box(1.02, 0.16, 1.02, 0, 0, 0, 0x8b5e34);
        break;
      case 'trash':
        m.add(new THREE.CylinderGeometry(0.32, 0.28, 0.9, 8), 0x5f7f6a);
        m.add(new THREE.CylinderGeometry(0.35, 0.35, 0.08, 8), 0x4c6957, at(0, 0.48, 0));
        break;
      case 'hydrant':
        m.add(new THREE.CylinderGeometry(0.17, 0.2, 0.7, 8), 0xd8413a);
        m.add(new THREE.SphereGeometry(0.19, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0xd8413a, at(0, 0.35, 0));
        m.add(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 6), 0xb8332d, at(0, 0.1, 0, 0, Math.PI / 2));
        break;
      case 'sign':
        m.box(0.08, 2.4, 0.08, 0, 0, 0, palette.metal);
        m.box(0.7, 0.5, 0.04, 0, 0.95, 0, palette.passenger);
        break;
      case 'glass':
        m.box(1.6, 1.8, 0.06, 0, 0, 0, 0xbfe3ef);
        m.box(1.7, 0.08, 0.1, 0, 0.92, 0, palette.metal);
        break;
    }
    g = m.build(this.mat)!.geometry;
    this.geos.set(kind, g);
    return g;
  }

  private spawn(kind: Kind, collider: RAPIER.ColliderDesc, pos: [number, number, number], material: ImpactMaterial, density: number, rotY = 0) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(...pos)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setLinearDamping(0.1)
        .setAngularDamping(0.3),
    );
    const c = this.world.createCollider(
      collider.setDensity(density).setCollisionGroups(GROUP_PROP).setFriction(0.6).setRestitution(0.3),
      body,
    );
    tagCollider(c, { material, isProp: true });
    let list = this.pending.get(kind);
    if (!list) this.pending.set(kind, (list = []));
    this.props.push({ body, kind, slot: list.length });
    list.push(new THREE.Matrix4().compose(new THREE.Vector3(...pos), q, this.one));
    body.sleep();
  }

  cone(x: number, z: number, y = 0) {
    this.spawn('cone', RAPIER.ColliderDesc.cone(0.375, 0.3), [x, y + 0.39, z], 'rubber', 40);
  }
  crate(x: number, y: number, z: number) {
    this.spawn('crate', RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5), [x, y, z], 'wood', 90);
  }
  trashCan(x: number, z: number, y = 0) {
    this.spawn('trash', RAPIER.ColliderDesc.cylinder(0.46, 0.33), [x, y + 0.46, z], 'plastic', 60);
  }
  hydrant(x: number, z: number, y = 0) {
    this.spawn('hydrant', RAPIER.ColliderDesc.cylinder(0.4, 0.2), [x, y + 0.4, z], 'hydrant', 900);
  }
  sign(x: number, z: number, y = 0, rotY = 0) {
    this.spawn('sign', RAPIER.ColliderDesc.cuboid(0.2, 1.2, 0.1), [x, y + 1.2, z], 'metal', 60, rotY);
  }
  glassPanel(x: number, z: number, y = 0, rotY = 0) {
    this.spawn('glass', RAPIER.ColliderDesc.cuboid(0.8, 0.9, 0.05), [x, y + 0.92, z], 'glass', 120, rotY);
  }

  /** Creates the instanced meshes once all props of the level are spawned (first sync). */
  private finish() {
    for (const [kind, list] of this.pending) {
      const mesh = new THREE.InstancedMesh(this.geo(kind), kind === 'glass' ? this.glassMat : this.mat, list.length);
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; // instances spread over the whole level
      this.scene.add(mesh);
      this.meshes.set(kind, mesh);
    }
    this.pending.clear();
  }

  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  sync() {
    if (this.pending.size) this.finish();
    for (const p of this.props) {
      if (p.body.isSleeping()) continue;
      const t = p.body.translation();
      const r = p.body.rotation();
      const mesh = this.meshes.get(p.kind)!;
      mesh.setMatrixAt(p.slot, this.m.compose(this.v.set(t.x, t.y, t.z), this.q.set(r.x, r.y, r.z, r.w), this.one));
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
