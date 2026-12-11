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

/** A street lamp: fixed until the taxi hits it fast enough, then it snaps off and falls. */
interface Lamp {
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  x: number;
  z: number;
  /** height of the base (sidewalk) and of the body origin above it */
  y: number;
  half: number;
  /** share of the knock speed needed (light signs go at half of it) */
  speedScale: number;
  /** how much it brakes the taxi, 1 = a lamp */
  weight: number;
}

export type LampStyle = 'iron' | 'sodium' | 'steel';
/** Other things on a fixed pole that snap off like lamps. */
export type MastKind = 'roundsign' | 'stringpole' | 'flag-0' | 'flag-1' | 'flag-2' | 'flag-3';
type Kind = 'cone' | 'crate' | 'trash' | 'hydrant' | 'sign' | 'glass' | `lamp-${LampStyle}` | MastKind;

const FLAG_COLORS = [0xff3d7f, 0x1fd1c1, 0xffc21a, 0x6a5acd];
/** Half height, collider radius, mass, knock speed share and braking weight per mast kind. */
const MAST: Record<MastKind, { half: number; r: number; mass: number; speedScale: number; weight: number }> = {
  roundsign: { half: 1.2, r: 0.1, mass: 35, speedScale: 0.5, weight: 0.25 },
  stringpole: { half: 3.3, r: 0.12, mass: 120, speedScale: 1, weight: 0.6 },
  'flag-0': { half: 5.5, r: 0.14, mass: 160, speedScale: 1, weight: 0.7 },
  'flag-1': { half: 5.5, r: 0.14, mass: 160, speedScale: 1, weight: 0.7 },
  'flag-2': { half: 5.5, r: 0.14, mass: 160, speedScale: 1, weight: 0.7 },
  'flag-3': { half: 5.5, r: 0.14, mass: 160, speedScale: 1, weight: 0.7 },
};

/** Pole half height per lamp style (the body origin sits at the middle of the pole). */
const LAMP_HALF: Record<LampStyle, number> = { iron: 2.5, sodium: 3.75, steel: 3.4 };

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
      case 'lamp-iron': {
        // Brownstones: cast-iron post with a lantern (origin at mid pole, base at −2.5)
        const b = -LAMP_HALF.iron;
        m.box(0.5, 0.6, 0.5, 0, b + 0.3, 0, 0x1f1d24);
        m.box(0.15, 3.6, 0.15, 0, b + 2.2, 0, 0x1f1d24);
        m.box(0.5, 0.08, 0.5, 0, b + 4, 0, 0x1f1d24);
        m.box(0.36, 0.55, 0.36, 0, b + 4.32, 0, 0xffe3a0);
        m.add(new THREE.ConeGeometry(0.42, 0.4, 4), 0x1f1d24, new THREE.Matrix4().compose(new THREE.Vector3(0, b + 4.8, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4), new THREE.Vector3(1, 1, 1)));
        break;
      }
      case 'lamp-sodium': {
        // Harbor: tall grey mast, one arm towards the road (+x) with an orange sodium head
        const H = LAMP_HALF.sodium * 2;
        m.add(new THREE.CylinderGeometry(0.1, 0.14, H, 6), 0x5c646b);
        m.box(2.2, 0.14, 0.14, 1, H / 2, 0, 0x5c646b);
        m.box(0.9, 0.3, 0.5, 2, H / 2 - 0.1, 0, 0x3c4248);
        m.box(0.7, 0.08, 0.36, 2, H / 2 - 0.3, 0, 0xffb85a);
        break;
      }
      case 'lamp-steel': {
        // Financial District: slim steel pole with a double arm
        const H = LAMP_HALF.steel * 2;
        m.add(new THREE.CylinderGeometry(0.07, 0.11, H, 8), 0xb9c1ca);
        m.box(2.6, 0.1, 0.12, 0, H / 2, 0, 0xb9c1ca);
        for (const k of [-1, 1]) {
          m.box(0.8, 0.18, 0.32, k * 1.3, H / 2 - 0.05, 0, 0x8a939c);
          m.box(0.7, 0.05, 0.26, k * 1.3, H / 2 - 0.17, 0, 0xf2f8ff);
        }
        break;
      }
      case 'roundsign': {
        // blue roundabout sign facing +z (origin at mid pole)
        m.add(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6), 0x8a939c);
        m.add(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 16), 0x2f6fc8, at(0, 1.3, 0, Math.PI / 2));
        m.add(new THREE.TorusGeometry(0.24, 0.04, 4, 12, Math.PI * 1.5), 0xffffff, at(0, 1.3, -0.035));
        break;
      }
      case 'stringpole':
        m.add(new THREE.CylinderGeometry(0.08, 0.1, 6.6, 6), 0x2a2830);
        break;
      default: {
        // harbor flag pole with its pennant towards +x
        const c = FLAG_COLORS[Number(kind.slice(5))];
        m.add(new THREE.CylinderGeometry(0.08, 0.12, 11, 6), 0xd9d4c7);
        m.box(2.6, 1.5, 0.06, 1.35, 4.5, 0, c);
        break;
      }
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

  private lamps: Lamp[] = [];

  /**
   * A street lamp at (x, y, z), y = top of the sidewalk. It stands as a fixed body and counts as a
   * solid obstacle (a normal crash) until `knockLamps` sees the taxi coming at it fast enough.
   * @param rotY turns the arm (sodium lamps reach towards the road)
   */
  lamp(style: LampStyle, x: number, y: number, z: number, rotY = 0) {
    this.pole(`lamp-${style}`, x, y, z, rotY, LAMP_HALF[style], 0.16, 250, 1, 1);
  }

  /** A roundabout sign, light-string pole or flag pole: snaps off like a lamp. y = ground level. */
  mast(kind: MastKind, x: number, y: number, z: number, rotY = 0) {
    const d = MAST[kind];
    this.pole(kind, x, y, z, rotY, d.half, d.r, d.mass, d.speedScale, d.weight);
  }

  private pole(kind: Kind, x: number, y: number, z: number, rotY: number, half: number, r: number, mass: number, speedScale: number, weight: number) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(x, y + half, z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setLinearDamping(0.15)
        .setAngularDamping(0.4),
    );
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(half, r).setDensity(mass / (Math.PI * r * r * half * 2)).setCollisionGroups(GROUP_PROP).setFriction(0.7).setRestitution(0.1),
      body,
    );
    tagCollider(collider, { material: 'metal' }); // solid like a wall while it stands
    let list = this.pending.get(kind);
    if (!list) this.pending.set(kind, (list = []));
    this.props.push({ body, kind, slot: list.length });
    list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + half, z), q, this.one));
    this.lamps.push({ body, collider, x, z, y, half, speedScale, weight });
  }

  /**
   * Called before each physics step: lamps the taxi is about to hit at `minSpeed` or more snap
   * off their base (GTA style) and fall the way the taxi was going, so it ploughs through instead
   * of stopping dead. Slower, they stay fixed and the hit is an ordinary crash.
   * @returns the summed braking weight of what was knocked over (a lamp counts 1)
   */
  knockLamps(pos: THREE.Vector3, vel: THREE.Vector3, minSpeed: number, dt: number) {
    const speed = Math.hypot(vel.x, vel.z);
    if (speed < minSpeed * 0.5 || !this.lamps.length) return 0;
    const dx = vel.x / speed;
    const dz = vel.z / speed;
    const reach = 2.7 + speed * dt * 3; // the taxi's nose plus a few steps of travel
    let n = 0;
    for (let i = this.lamps.length - 1; i >= 0; i--) {
      const l = this.lamps[i];
      if (speed < minSpeed * l.speedScale) continue;
      const rx = l.x - pos.x;
      const rz = l.z - pos.z;
      const along = rx * dx + rz * dz;
      if (along < -0.5 || along > reach) continue;
      if (Math.abs(rx * dz - rz * dx) > 1.25) continue; // beside the car's path
      if (Math.abs(pos.y - (l.y + 0.5)) > 2.5) continue; // taxi flying over it
      this.lamps.splice(i, 1);
      const b = l.body;
      b.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      tagCollider(l.collider, { material: 'metal', isProp: true });
      // flung ahead about as fast as the taxi was going (so it is not just pushed along upright),
      // tipping over forward with a random lean to one side
      const side = (Math.random() - 0.5) * 0.8;
      const fx = dx - dz * side;
      const fz = dz + dx * side;
      b.setLinvel({ x: fx * speed * 0.95, y: 1.8, z: fz * speed * 0.95 }, true);
      const w = 1.2 + speed * 0.12; // rad/s
      b.setAngvel({ x: fz * w, y: (Math.random() - 0.5) * 2, z: -fx * w }, true);
      n += l.weight;
    }
    return n;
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
      if (p.body.isSleeping() || p.body.isFixed()) continue;
      const t = p.body.translation();
      const r = p.body.rotation();
      const mesh = this.meshes.get(p.kind)!;
      mesh.setMatrixAt(p.slot, this.m.compose(this.v.set(t.x, t.y, t.z), this.q.set(r.x, r.y, r.z, r.w), this.one));
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
