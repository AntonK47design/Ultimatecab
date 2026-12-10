import * as THREE from 'three';
import { palette } from '../config/palette';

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
