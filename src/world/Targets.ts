import * as THREE from 'three';
import { palette } from '../config/palette';
import { gameConfig } from '../config/game';

/**
 * Draw order: the city first, then the arrow, then the cars. The arrow writes no depth, so a car
 * behind it simply paints over it – the arrow never hides the traffic ahead. Arrow and cars are
 * both in the transparent pass (the cars at full opacity), where this order holds.
 */
export const ARROW_RENDER_ORDER = 2;
export const CARS_RENDER_ORDER = 3;

/**
 * Own 3D direction arrow floating above the taxi: a chunky flat chevron that
 * points roughly towards the target (no route, finding shortcuts is the fun).
 * Turquoise while looking for a passenger, pink while carrying one.
 */
export class TargetArrow {
  readonly root = new THREE.Group();
  private mat: THREE.MeshLambertMaterial;
  private yaw = 0;
  private t = 0;
  private toCar = new THREE.Vector3();
  private toArrow = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 1.1);
    shape.lineTo(0.85, 0.05);
    shape.lineTo(0.38, 0.05);
    shape.lineTo(0.38, -0.8);
    shape.lineTo(-0.38, -0.8);
    shape.lineTo(-0.38, 0.05);
    shape.lineTo(-0.85, 0.05);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.34, bevelEnabled: false });
    geo.translate(0, 0, -0.17);
    geo.rotateX(-Math.PI / 2); // lay flat, tip towards −Z
    this.mat = new THREE.MeshLambertMaterial({
      color: palette.accent,
      emissive: 0x401020,
      flatShading: true,
      depthWrite: false,
      transparent: true,
    });
    const mesh = new THREE.Mesh(geo, this.mat);
    mesh.renderOrder = ARROW_RENDER_ORDER;
    mesh.scale.setScalar(0.9);
    this.root.add(mesh);
    this.root.rotation.order = 'YXZ';
    scene.add(this.root);
  }

  setMode(kind: 'passenger' | 'destination' | 'none') {
    this.root.visible = kind !== 'none';
    if (kind === 'passenger') {
      this.mat.color.setHex(palette.passenger);
      this.mat.emissive.setHex(0x0a3a36);
    } else {
      this.mat.color.setHex(palette.accent);
      this.mat.emissive.setHex(0x401020);
    }
  }

  update(dt: number, taxiPos: THREE.Vector3, target: THREE.Vector3 | null, camera?: THREE.Camera, cars?: Iterable<{ x: number; z: number }>) {
    this.t += dt;
    if (!target) return;
    const want = Math.atan2(-(target.x - taxiPos.x), -(target.z - taxiPos.z));
    const diff = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
    this.yaw += diff * Math.min(1, dt * 8);
    this.root.position.set(taxiPos.x, taxiPos.y + gameConfig.arrowHeight + Math.sin(this.t * 3) * 0.1, taxiPos.z);
    // tip raised so the flat top faces the chase camera instead of being seen edge-on
    this.root.rotation.set(0.5, this.yaw, 0);

    const behind = camera && cars ? this.carBehind(camera, cars) : false;
    const opacity = behind ? gameConfig.arrowFadeOpacity : 1;
    const step = (dt / gameConfig.arrowFadeTime) * (1 - gameConfig.arrowFadeOpacity);
    this.mat.opacity += Math.max(-step, Math.min(step, opacity - this.mat.opacity));
  }

  /** Is any car on screen in the arrow's area (further away than the arrow)? */
  private carBehind(camera: THREE.Camera, cars: Iterable<{ x: number; z: number }>) {
    const cam = camera.position;
    const dir = this.toArrow.copy(this.root.position).sub(cam);
    const distA = dir.length();
    dir.divideScalar(distA);
    // arrow ~1 m across, a car ~2.5 m: compare the angle between them with their angular sizes
    const arrowR = 1.1 / distA;
    for (const c of cars) {
      const v = this.toCar.set(c.x - cam.x, 0.8 - cam.y, c.z - cam.z);
      const d = v.length();
      if (d < distA || d > 140) continue;
      const cos = v.dot(dir) / d;
      if (cos < 0.9) continue;
      if (Math.acos(Math.min(1, cos)) < arrowR + 1.4 / d) return true;
    }
    return false;
  }
}

/** Tall soft column of pink light marking the destination, visible over the rooftops. */
export class LightColumn {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private t = 0;

  constructor(scene: THREE.Scene, color: number = palette.accent, radius = 2.6, height = 80) {
    const geo = new THREE.CylinderGeometry(radius, radius, height, 16, 1, true);
    geo.translate(0, height / 2, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uHeight: { value: height } },
      vertexShader: /* glsl */ `
        uniform float uHeight;
        varying float vH;
        varying vec3 vN;
        varying vec3 vView;
        void main() {
          vH = position.y / uHeight;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uTime;
        varying float vH;
        varying vec3 vN;
        varying vec3 vView;
        void main() {
          float rim = 1.0 - abs(dot(vN, vView));
          float fade = (1.0 - vH) * (1.0 - vH);
          float pulse = 0.85 + 0.15 * sin(uTime * 4.0 - vH * 20.0);
          float a = (0.25 + 0.55 * rim) * fade * pulse;
          gl_FragColor = vec4(uColor + 0.25, a);
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
    scene.add(this.mesh);
  }

  show(pos: THREE.Vector3 | null) {
    this.mesh.visible = !!pos;
    if (pos) this.mesh.position.set(pos.x, 0, pos.z);
  }

  update(dt: number) {
    this.t += dt;
    this.mat.uniforms.uTime.value = this.t;
  }
}
