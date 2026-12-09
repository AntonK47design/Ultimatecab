import * as THREE from 'three';

const COLORS = [0xff3d7f, 0xffc21a, 0x1fd1c1, 0xffffff, 0x8a5bd1];

/** Confetti burst on delivery: small spinning squares, one draw call. */
export class Confetti {
  private mesh: THREE.InstancedMesh;
  private n = 140;
  private pos: THREE.Vector3[] = [];
  private vel: THREE.Vector3[] = [];
  private rot: THREE.Euler[] = [];
  private spin: THREE.Vector3[] = [];
  private life: number[] = [];
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private active = false;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.PlaneGeometry(0.16, 0.24);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), this.n);
    const c = new THREE.Color();
    for (let i = 0; i < this.n; i++) {
      this.mesh.setColorAt(i, c.setHex(COLORS[i % COLORS.length]));
      this.pos.push(new THREE.Vector3());
      this.vel.push(new THREE.Vector3());
      this.rot.push(new THREE.Euler());
      this.spin.push(new THREE.Vector3());
      this.life.push(0);
    }
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  burst(at: THREE.Vector3) {
    for (let i = 0; i < this.n; i++) {
      this.pos[i].copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 1 + Math.random(), (Math.random() - 0.5) * 1.5));
      const a = Math.random() * Math.PI * 2;
      const sp = 2 + Math.random() * 5;
      this.vel[i].set(Math.cos(a) * sp, 6 + Math.random() * 6, Math.sin(a) * sp);
      this.spin[i].set(Math.random() * 12, Math.random() * 12, Math.random() * 12);
      this.life[i] = 2 + Math.random() * 1.5;
    }
    this.active = true;
    this.mesh.visible = true;
  }

  update(dt: number) {
    if (!this.active) return;
    let alive = 0;
    for (let i = 0; i < this.n; i++) {
      this.life[i] -= dt;
      const v = this.vel[i];
      v.y -= 9 * dt;
      v.multiplyScalar(Math.exp(-dt * 1.6));
      if (v.y < -2.5) v.y = -2.5; // flutter
      this.pos[i].addScaledVector(v, dt);
      if (this.pos[i].y < 0.05) this.pos[i].y = 0.05;
      const r = this.rot[i];
      r.x += this.spin[i].x * dt;
      r.y += this.spin[i].y * dt;
      r.z += this.spin[i].z * dt;
      const sc = this.life[i] > 0 ? Math.min(1, this.life[i] * 2) : 0;
      if (sc > 0) alive++;
      this.s.setScalar(sc);
      this.m4.compose(this.pos[i], this.q.setFromEuler(r), this.s);
      this.mesh.setMatrixAt(i, this.m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!alive) {
      this.active = false;
      this.mesh.visible = false;
    }
  }
}
