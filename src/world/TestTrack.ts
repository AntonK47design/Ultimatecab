import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { palette } from '../config/palette';
import { GROUP_PROP, GROUP_STATIC, tagCollider, type ImpactMaterial, type Surface } from './physics';

interface Prop {
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
}

const lambert = (color: number) => new THREE.MeshLambertMaterial({ color, flatShading: true });

/**
 * Milestone-1 test track: a big open lot with ramps, cones, crates, stairs,
 * a long wall to scrape along, different road surfaces and bumps.
 */
export class TestTrack {
  private props: Prop[] = [];
  private mats = new Map<number, THREE.Material>();

  constructor(
    private world: RAPIER.World,
    private scene: THREE.Scene,
  ) {
    this.build();
  }

  private m(color: number) {
    let mm = this.mats.get(color);
    if (!mm) {
      mm = lambert(color);
      this.mats.set(color, mm);
    }
    return mm;
  }

  // ---------------- helpers ----------------
  private staticBox(
    size: [number, number, number],
    pos: [number, number, number],
    color: number,
    material: ImpactMaterial = 'concrete',
    surface?: Surface,
    rotY = 0,
  ) {
    const [w, h, d] = size;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.m(color));
    mesh.position.set(...pos);
    mesh.rotation.y = rotY;
    this.scene.add(mesh);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0));
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(...pos).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    );
    const c = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setCollisionGroups(GROUP_STATIC).setFriction(0.6),
      body,
    );
    tagCollider(c, { material, surface });
    return mesh;
  }

  /** Wedge rising towards −Z (driving direction from spawn) with a sheer drop at the end. */
  private ramp(x: number, z: number, width: number, length: number, height: number, rotY = 0, color: number = palette.concrete) {
    const hw = width / 2;
    const hl = length / 2;
    const pts = [
      new THREE.Vector3(-hw, 0, hl),
      new THREE.Vector3(hw, 0, hl),
      new THREE.Vector3(-hw, 0, -hl),
      new THREE.Vector3(hw, 0, -hl),
      new THREE.Vector3(-hw, height, -hl),
      new THREE.Vector3(hw, height, -hl),
    ];
    const geo = new ConvexGeometry(pts);
    const mesh = new THREE.Mesh(geo, this.m(color));
    mesh.position.set(x, 0, z);
    mesh.rotation.y = rotY;
    this.scene.add(mesh);
    // accent stripe on the lip
    const lip = new THREE.Mesh(new THREE.BoxGeometry(width, 0.06, 0.4), this.m(palette.accent));
    lip.position.set(0, height + 0.01, -hl + 0.2);
    lip.rotation.x = Math.atan2(height, length);
    mesh.add(lip);

    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0));
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(x, 0, z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    );
    const flat = new Float32Array(pts.flatMap((p) => [p.x, p.y, p.z]));
    const cd = RAPIER.ColliderDesc.convexHull(flat)!.setCollisionGroups(GROUP_STATIC).setFriction(0.6);
    tagCollider(this.world.createCollider(cd, body), { material: 'concrete', surface: 'asphalt' });
  }

  private dynamicProp(
    mesh: THREE.Object3D,
    collider: RAPIER.ColliderDesc,
    pos: [number, number, number],
    material: ImpactMaterial,
    density: number,
  ) {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(...pos).setLinearDamping(0.1).setAngularDamping(0.3),
    );
    const c = this.world.createCollider(
      collider.setDensity(density).setCollisionGroups(GROUP_PROP).setFriction(0.6).setRestitution(0.3),
      body,
    );
    tagCollider(c, { material, isProp: true });
    mesh.position.set(...pos);
    this.scene.add(mesh);
    this.props.push({ body, mesh });
  }

  private cone(x: number, z: number) {
    const g = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.75, 8), this.m(0xff7a2f));
    g.add(cone);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.12, 8), this.m(0xffffff));
    band.position.y = 0.05;
    g.add(band);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 0.6), this.m(0xff7a2f));
    base.position.y = -0.36;
    g.add(base);
    this.dynamicProp(g, RAPIER.ColliderDesc.cone(0.375, 0.3), [x, 0.39, z], 'rubber', 40);
  }

  private crate(x: number, y: number, z: number, s = 1) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), this.m(0xc08a4e));
    const edge = new THREE.Mesh(new THREE.BoxGeometry(s * 1.02, s * 0.16, s * 1.02), this.m(0x8b5e34));
    mesh.add(edge);
    this.dynamicProp(mesh, RAPIER.ColliderDesc.cuboid(s / 2, s / 2, s / 2), [x, y, z], 'wood', 90);
  }

  private trashCan(x: number, z: number) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.9, 8), this.m(0x5f7f6a)));
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.08, 8), this.m(0x4c6957));
    lid.position.y = 0.48;
    g.add(lid);
    this.dynamicProp(g, RAPIER.ColliderDesc.cylinder(0.46, 0.33), [x, 0.46, z], 'plastic', 60);
  }

  private hydrant(x: number, z: number) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.7, 8), this.m(0xd8413a)));
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), this.m(0xd8413a));
    cap.position.y = 0.35;
    g.add(cap);
    const nub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 6), this.m(0xb8332d));
    nub.rotation.z = Math.PI / 2;
    nub.position.y = 0.1;
    g.add(nub);
    this.dynamicProp(g, RAPIER.ColliderDesc.cylinder(0.4, 0.2), [x, 0.4, z], 'hydrant', 900);
  }

  private sign(x: number, z: number) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.4, 0.08), this.m(palette.metal));
    g.add(pole);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.04), this.m(palette.passenger));
    plate.position.y = 0.95;
    g.add(plate);
    this.dynamicProp(g, RAPIER.ColliderDesc.cuboid(0.2, 1.2, 0.1), [x, 1.2, z], 'metal', 60);
  }

  private glassPanel(x: number, z: number) {
    const g = new THREE.Group();
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 1.8, 0.06),
      new THREE.MeshLambertMaterial({ color: 0xbfe3ef, transparent: true, opacity: 0.55 }),
    );
    g.add(glass);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.1), this.m(palette.metal));
    frame.position.y = 0.92;
    g.add(frame);
    this.dynamicProp(g, RAPIER.ColliderDesc.cuboid(0.8, 0.9, 0.05), [x, 0.92, z], 'glass', 120);
  }

  private stairs(x: number, z: number) {
    const steps = 6;
    const stepH = 0.18;
    const stepD = 1.3;
    const width = 9;
    for (let i = 0; i < steps; i++) {
      const h = stepH * (i + 1);
      this.staticBox([width, h, stepD], [x, h / 2, z - i * stepD], i % 2 ? palette.buildingLight : palette.concrete, 'concrete', 'cobble');
    }
    const topH = stepH * steps;
    const platLen = 12;
    this.staticBox(
      [width, topH, platLen],
      [x, topH / 2, z - steps * stepD - platLen / 2 + stepD / 2],
      palette.buildingLight,
      'concrete',
      'cobble',
    );
  }

  // ---------------- layout ----------------
  private build() {
    const S = 240;
    // ground
    const ground = new THREE.Mesh(new THREE.BoxGeometry(S, 1, S), this.m(palette.asphalt));
    ground.position.y = -0.5;
    this.scene.add(ground);
    const gb = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
    const gc = this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(S / 2, 0.5, S / 2).setCollisionGroups(GROUP_STATIC).setFriction(0.8),
      gb,
    );
    tagCollider(gc, { material: 'concrete', surface: 'asphalt' });

    // painted lane lines (visual only)
    const lineMat = this.m(palette.line);
    for (let i = -10; i <= 10; i++) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.02, 4), lineMat);
      l.position.set(0, 0.01, i * 10);
      this.scene.add(l);
      const l2 = new THREE.Mesh(new THREE.BoxGeometry(4, 0.02, 0.25), lineMat);
      l2.position.set(i * 10, 0.01, 70);
      this.scene.add(l2);
    }

    // boundary walls
    const half = S / 2 - 6;
    this.staticBox([S - 12, 2.2, 1], [0, 1.1, -half], palette.buildingDark);
    this.staticBox([S - 12, 2.2, 1], [0, 1.1, half], palette.buildingDark);
    this.staticBox([1, 2.2, S - 12], [-half, 1.1, 0], palette.buildingDark);
    this.staticBox([1, 2.2, S - 12], [half, 1.1, 0], palette.buildingDark);

    // long scrape wall
    this.staticBox([1, 2, 90], [-45, 1, -30], palette.buildingLight);
    // short concrete blocks to bump into
    this.staticBox([3, 1, 3], [30, 0.5, 15], palette.concrete);
    this.staticBox([3, 1, 3], [36, 0.5, 15], palette.concrete);

    // ramps
    this.ramp(0, -40, 7, 9, 1.4);
    this.ramp(-22, -75, 9, 14, 3.0, 0, palette.buildingLight);
    this.ramp(22, -60, 6, 3.5, 0.8);
    this.ramp(60, -10, 7, 10, 2.0, Math.PI / 2);
    // landing ramp after the big jump (downhill)
    this.ramp(-22, -100, 9, 14, 3.0, Math.PI, palette.buildingLight);

    // stairs up to a platform with a drop
    this.stairs(40, -30);

    // surfaces
    const patch = (sx: number, sz: number, x: number, z: number, color: number, surface: Surface, material: ImpactMaterial) =>
      this.staticBox([sx, 0.06, sz], [x, 0.03, z], color, material, surface);
    patch(22, 22, 30, 40, palette.cobble, 'cobble', 'concrete');
    patch(22, 22, -30, 40, palette.grass, 'grass', 'concrete');
    patch(8, 26, 0, 45, palette.metal, 'metal', 'metal');
    // cobble texture: a few darker stones for readability
    for (let i = 0; i < 40; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.02, 0.6), this.m(0x766c66));
      s.position.set(30 + (Math.random() - 0.5) * 20, 0.07, 40 + (Math.random() - 0.5) * 20);
      s.rotation.y = Math.random();
      this.scene.add(s);
    }

    // bumps / potholes strip
    for (let i = 0; i < 6; i++) this.staticBox([8, 0.14, 0.5], [-60, 0.07, 30 - i * 2.4], palette.line, 'concrete', 'asphalt');

    // cones slalom
    for (let i = 0; i < 9; i++) this.cone(15 + (i % 2 ? 2.5 : -2.5), 0 - i * 7);
    // cone gate
    for (let i = 0; i < 6; i++) this.cone(-8 + i * 0.9, -20);

    // crate pyramid
    const cx = -15;
    const cz = -32;
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 3 - row; i++) {
        this.crate(cx + (i - (2 - row) / 2) * 1.05, 0.5 + row * 1.0, cz);
      }
    }
    // loose crates
    this.crate(10, 0.5, -90);
    this.crate(11.2, 0.5, -90);
    this.crate(10.6, 1.5, -90);

    // street furniture along the scrape wall
    for (let i = 0; i < 5; i++) this.trashCan(-42, -5 - i * 12);
    for (let i = 0; i < 4; i++) this.hydrant(-40.5, -11 - i * 14);
    for (let i = 0; i < 4; i++) this.sign(-8 + i * 5, 25);
    this.glassPanel(8, 25);
    this.glassPanel(-12, 12);
  }

  /** Copy physics transforms of loose props into their meshes. */
  sync() {
    for (const p of this.props) {
      if (p.body.isSleeping()) continue;
      const t = p.body.translation();
      const r = p.body.rotation();
      p.mesh.position.set(t.x, t.y, t.z);
      p.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }
}
