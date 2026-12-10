import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { GROUP_PROP, tagCollider } from './physics';
import { pickVehicle, VEHICLES, VehicleMeshes, type VehicleModel } from './vehicleModels';

export interface Car {
  body: RAPIER.RigidBody;
  halfLength: number;
  index: number;
}

interface Parked extends Car {
  model: VehicleModel;
  slot: number;
  shadow: number;
}

/**
 * Parked vehicles along the curbs (sedans, compacts, SUVs, pickups, vans): heavy dynamic
 * bodies that can be shoved, drawn as one InstancedMesh per model plus instanced shadows.
 */
export class ParkedCars {
  readonly cars: Parked[] = [];
  private pending: { x: number; z: number; yaw: number; r: number }[] = [];
  private meshes!: VehicleMeshes;
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(
    private world: RAPIER.World,
    private scene: THREE.Scene,
  ) {}

  /** r: random number in [0, 1) picking model and colour. */
  add(x: number, z: number, yaw: number, r: number) {
    this.pending.push({ x, z, yaw, r });
  }

  /** Create bodies and the instanced meshes once all cars are placed. */
  finish() {
    this.meshes = new VehicleMeshes(VEHICLES, Math.max(1, this.pending.length), false);
    this.pending.forEach((c, i) => {
      const model = pickVehicle((c.r * 7.31) % 1, 'parkWeight');
      const color = model.colors[Math.floor(c.r * 97) % model.colors.length];
      const q = this.q.setFromAxisAngle(this.up, c.yaw);
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(c.x, model.y, c.z)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
          .setLinearDamping(0.8)
          .setAngularDamping(1.5),
      );
      const col = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(...model.half).setMass(model.mass).setFriction(0.9).setRestitution(0.1).setCollisionGroups(GROUP_PROP),
        body,
      );
      tagCollider(col, { material: 'metal', isCar: true });
      body.sleep();
      const { slot, shadow } = this.meshes.add(model, color);
      this.cars.push({ body, halfLength: model.half[2], index: i, model, slot, shadow });
      this.meshes.write(model, slot, shadow, { x: c.x, y: model.y, z: c.z }, q);
    });
    this.meshes.flag();
    this.meshes.addTo(this.scene);
    this.pending = [];
  }

  /** before rendering: level of detail and view culling */
  cull(camera: THREE.Camera) {
    this.meshes?.cull(camera);
  }

  sync() {
    let dirty = false;
    for (const c of this.cars) {
      if (c.body.isSleeping()) continue;
      this.meshes.write(c.model, c.slot, c.shadow, c.body.translation(), c.body.rotation());
      dirty = true;
    }
    if (dirty) this.meshes.flag();
  }
}
