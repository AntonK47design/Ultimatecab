import * as THREE from 'three';
import { palette } from '../config/palette';
import { BODY_PIVOT_Y, box, hull, mat, type TaxiMesh } from './taxiMesh';

/**
 * Scooter taxi in the same faceted style: round rear cowl over the engine, leg shield,
 * floorboard, handlebar with headlight, a rider in a yellow helmet and a little lit
 * TAXI box on the rear rack. Physics still uses four (invisible, narrow) wheel rays;
 * only the front-left and rear-left pivots carry visible wheels, centred at x = 0.
 * Forward is −Z.
 */
export function buildVespaMesh(wheelLocal: THREE.Vector3[], wheelRadius: number): TaxiMesh {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = BODY_PIVOT_Y;
  root.add(bodyPivot);
  const body = new THREE.Group();
  body.position.y = -BODY_PIVOT_Y;
  bodyPivot.add(body);

  const paint = mat(0x7fd6c2);
  const dark = mat(palette.trim);
  const chrome = mat(0xd9d4c7);
  const light = mat(0xfff6d8, 0x7a6d48);
  const tail = mat(0xff4a4a, 0x401010);
  const sign = mat(0xfff3c4, 0x4a3e14);
  const jacket = mat(0x34406b);
  const jeans = mat(0x3d4a66);
  const skin = mat(0xe0ac7e);
  const helmet = mat(palette.taxi);

  const zF = wheelLocal[0].z;
  const zR = wheelLocal[2].z;
  const add = (m: THREE.Mesh, noDent = false) => {
    if (noDent) m.userData.noDent = true;
    body.add(m);
    return m;
  };

  // rear cowl over the engine and the rear wheel (round, bulging sides)
  add(
    hull(
      [
        [0.18, -0.26, zR - 0.42],
        [0.3, -0.24, zR - 0.2],
        [0.3, -0.24, zR + 0.22],
        [0.16, -0.22, zR + 0.38],
        [0.26, 0.12, zR - 0.38],
        [0.26, 0.16, zR + 0.1],
        [0.12, 0.08, zR + 0.36],
        [0.16, 0.22, zR - 0.3],
        [0.14, 0.22, zR + 0.12],
      ],
      paint,
    ),
  );
  // seat
  add(hull([[0.15, 0.2, zR - 0.42], [0.15, 0.2, zR + 0.16], [0.13, 0.31, zR - 0.38], [0.13, 0.31, zR + 0.12]], dark));
  // floorboard
  add(box(0.36, 0.07, zR - zF - 0.62, dark, 0, -0.27, (zF + zR) / 2 + 0.04));
  // leg shield, slanted forward, with a chrome edge
  add(hull([[0.27, -0.3, zF + 0.32], [0.27, -0.3, zF + 0.4], [0.17, 0.5, zF + 0.22], [0.17, 0.5, zF + 0.3]], paint));
  add(hull([[0.05, -0.3, zF + 0.28], [0.05, 0.52, zF + 0.18], [0.05, -0.3, zF + 0.31], [0.05, 0.52, zF + 0.21]], chrome));
  // steering column, headset, handlebar, headlight
  add(hull([[0.05, 0.0, zF + 0.16], [0.05, 0.62, zF + 0.1], [0.05, 0.0, zF + 0.24], [0.05, 0.62, zF + 0.18]], dark));
  add(hull([[0.13, 0.58, zF + 0.04], [0.13, 0.58, zF + 0.26], [0.1, 0.72, zF + 0.08], [0.1, 0.72, zF + 0.24]], paint));
  add(box(0.7, 0.05, 0.05, chrome, 0, 0.7, zF + 0.2));
  add(box(0.12, 0.1, 0.04, light, 0, 0.64, zF + 0.03));
  add(box(0.12, 0.07, 0.04, tail, 0, 0.0, zR + 0.4));
  // rear rack with the TAXI box and its lit sign
  add(box(0.42, 0.28, 0.34, paint, 0, 0.36, zR + 0.36));
  const s = hull([[0.18, 0.5, zR + 0.26], [0.18, 0.5, zR + 0.46], [0.13, 0.66, zR + 0.3], [0.13, 0.66, zR + 0.42]], sign);
  s.userData.sign = true;
  add(s);

  // rider (not dented)
  add(hull([[0.2, 0.32, zR - 0.32], [0.2, 0.32, zR - 0.02], [0.18, 0.82, zR - 0.4], [0.18, 0.82, zR - 0.14]], jacket), true);
  add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 0), skin), true).position.set(0, 0.96, zR - 0.3);
  const hm = add(new THREE.Mesh(new THREE.SphereGeometry(0.19, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.62), helmet), true);
  hm.position.set(0, 0.98, zR - 0.3);
  for (const x of [-1, 1]) {
    // arm from the shoulder to the grip
    const arm: [number, number, number][] = [
      [x * 0.17, 0.8, zR - 0.32], [x * 0.17, 0.7, zR - 0.32], [x * 0.25, 0.75, zR - 0.32], [x * 0.21, 0.75, zR - 0.22],
      [x * 0.3, 0.73, zF + 0.2], [x * 0.3, 0.67, zF + 0.2], [x * 0.35, 0.7, zF + 0.2],
    ];
    add(hull(arm, jacket, false), true);
    // thigh and shin
    add(box(0.13, 0.12, 0.42, jeans, x * 0.13, 0.34, zR - 0.46), true);
    add(box(0.12, 0.44, 0.13, jeans, x * 0.13, 0.04, zR - 0.66), true).rotation.x = 0.25;
  }

  // wheels: only the left pivots carry a wheel, moved to the centre line
  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.16, 8);
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(wheelRadius * 0.55, wheelRadius * 0.55, 0.18, 5);
  hubGeo.rotateZ(Math.PI / 2);
  const tireMat = mat(palette.tire);
  const hubMat = mat(0xb8b2a6);
  const wheelPivots: THREE.Group[] = [];
  const wheelSpins: THREE.Group[] = [];
  wheelLocal.forEach((p, i) => {
    const pivot = new THREE.Group();
    pivot.position.copy(p);
    const spin = new THREE.Group();
    if (i === 0 || i === 2) {
      pivot.position.x = 0;
      spin.add(new THREE.Mesh(tireGeo, tireMat));
      spin.add(new THREE.Mesh(hubGeo, hubMat));
    }
    if (i === 0) {
      // front mudguard turns with the wheel
      pivot.add(hull([[0.11, wheelRadius + 0.02, -0.26], [0.11, wheelRadius + 0.02, 0.2], [0.09, wheelRadius + 0.12, -0.16], [0.09, wheelRadius + 0.12, 0.12], [0.11, 0.05, -0.33]], paint));
    }
    pivot.add(spin);
    root.add(pivot);
    wheelPivots.push(pivot);
    wheelSpins.push(spin);
  });

  return { root, bodyPivot, body, wheelPivots, wheelSpins, paint, wellTop: 9 };
}
