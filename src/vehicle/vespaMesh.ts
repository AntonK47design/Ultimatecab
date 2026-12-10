import * as THREE from 'three';
import { palette } from '../config/palette';
import { BODY_PIVOT_Y, box, gloss, hull, mat, type TaxiMesh } from './taxiMesh';

/**
 * Scooter taxi in the same faceted style: round rear cowl over the engine, leg shield,
 * floorboard, handlebar with headlight, a rider in a yellow helmet and a little lit
 * TAXI box on the rear rack. Physics still uses four (invisible, narrow) wheel rays;
 * only the front-left and rear-left pivots carry visible wheels, centred at x = 0.
 * Forward is −Z.
 */
export type VespaStyleId = 'menta' | 'rosso' | 'giallo' | 'notte';

export interface VespaDesign {
  id: VespaStyleId;
  price: number;
  paint: number;
  /** leg shield and front mudguard (default: paint) */
  shield?: number;
  seat: number;
  helmet: number;
  jacket: number;
  /** what rides on the back rack */
  rack: 'box' | 'checkerBox' | 'spare';
  /** thin lines along the cowl and the leg shield */
  pinstripe?: number;
  windscreen: boolean;
  mirrors: boolean;
  whitewall: boolean;
  /** sign colour and glow */
  sign: [number, number];
}

export const vespaDesigns: VespaDesign[] = [
  { id: 'menta', price: 0, paint: 0x7fd6c2, seat: 0x2d2a33, helmet: palette.taxi, jacket: 0x34406b, rack: 'box', windscreen: false, mirrors: false, whitewall: false, sign: [0xfff3c4, 0x4a3e14] },
  { id: 'rosso', price: 500, paint: 0xc8323a, seat: 0xeee3c8, helmet: 0xf4f1e8, jacket: 0x3b3f48, rack: 'spare', windscreen: false, mirrors: true, whitewall: true, sign: [0xfff3c4, 0x4a3e14] },
  { id: 'giallo', price: 900, paint: palette.taxi, shield: 0xf4f1e8, seat: 0x1d1b22, helmet: 0x1d1b22, jacket: 0x2b2733, rack: 'checkerBox', windscreen: true, mirrors: true, whitewall: false, sign: [0xffffff, 0x505050] },
  { id: 'notte', price: 1600, paint: 0x26252c, seat: 0xa0703c, helmet: 0xd9b45a, jacket: 0x5a3a2a, rack: 'box', pinstripe: 0xd9b45a, windscreen: true, mirrors: true, whitewall: true, sign: [0xffd27a, 0x8a5a10] },
];
export const defaultVespa: VespaStyleId = 'menta';
export const vespaDesignById = (id: string) => vespaDesigns.find((d) => d.id === id) ?? vespaDesigns[0];

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

/** Side view as a small SVG for the garage cards (paint = currentColor). */
export function vespaSilhouette(d: VespaDesign): string {
  const shield = d.shield ? hex(d.shield) : 'currentColor';
  const wheel = (z: number) =>
    `<circle cx="${z}" cy="-0.3" r="0.29" fill="#26242b"/><circle cx="${z}" cy="-0.3" r="${d.whitewall ? 0.2 : 0.14}" fill="${d.whitewall ? '#f1ede2' : '#b9bcc2'}"/>${d.whitewall ? `<circle cx="${z}" cy="-0.3" r="0.12" fill="#b9bcc2"/>` : ''}`;
  const rack =
    d.rack === 'spare'
      ? `<circle cx="1.02" cy="-0.62" r="0.2" fill="#26242b"/><circle cx="1.02" cy="-0.62" r="0.11" fill="#f1ede2"/><rect x="0.86" y="-0.95" width="0.3" height="0.11" rx="0.03" fill="${hex(d.sign[0])}" stroke="#2b2733" stroke-width="0.02"/>`
      : `<rect x="0.78" y="-0.98" width="0.36" height="0.3" rx="0.04" fill="${d.rack === 'checkerBox' ? '#f4f1e8' : 'currentColor'}" stroke="#2b2733" stroke-width="0.025"/>${d.rack === 'checkerBox' ? '<path d="M0.78 -0.8h0.09v0.06h-0.09zM0.96 -0.8h0.09v0.06h-0.09zM0.87 -0.74h0.09v0.06h-0.09zM1.05 -0.74h0.09v0.06h-0.09z" fill="#1d1b22"/>' : ''}<rect x="0.82" y="-1.12" width="0.28" height="0.13" rx="0.03" fill="${hex(d.sign[0])}" stroke="#2b2733" stroke-width="0.02"/>`;
  return `<svg class="sil" viewBox="-1.25 -1.35 2.5 1.15" aria-hidden="true">
    <path d="M0.1 -0.33 L0.18 -0.62 Q0.5 -0.86 0.86 -0.7 Q1.06 -0.6 1.04 -0.4 L1.0 -0.33 Z" fill="currentColor" stroke="#2b2733" stroke-width="0.04"/>
    <rect x="-0.5" y="-0.38" width="0.7" height="0.08" fill="#2b2733"/>
    <path d="M-0.46 -0.33 L-0.38 -0.33 L-0.56 -1.02 L-0.66 -1.02 Z" fill="${shield}" stroke="#2b2733" stroke-width="0.03"/>
    <path d="M-0.98 -0.42 Q-0.72 -0.72 -0.44 -0.46 L-0.5 -0.42 Q-0.72 -0.62 -0.92 -0.4 Z" fill="${shield}" stroke="#2b2733" stroke-width="0.02"/>
    <rect x="-0.74" y="-1.1" width="0.2" height="0.1" rx="0.03" fill="currentColor" stroke="#2b2733" stroke-width="0.02"/>
    <rect x="-0.8" y="-1.15" width="0.06" height="0.06" fill="#fff6d8"/>
    ${d.windscreen ? '<path d="M-0.66 -1.1 L-0.6 -1.33 L-0.52 -1.31 L-0.56 -1.1 Z" fill="#9fc3d8" opacity="0.8"/>' : ''}
    <rect x="0.14" y="-0.8" width="0.6" height="0.09" rx="0.04" fill="${hex(d.seat)}" stroke="#2b2733" stroke-width="0.02"/>
    ${rack}${wheel(-0.7)}${wheel(0.7)}
    ${d.pinstripe ? `<path d="M0.22 -0.58 Q0.5 -0.78 0.84 -0.64" stroke="${hex(d.pinstripe)}" stroke-width="0.025" fill="none"/>` : ''}
  </svg>`;
}

export function buildVespaMesh(wheelLocal: THREE.Vector3[], wheelRadius: number, d: VespaDesign = vespaDesigns[0]): TaxiMesh {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = BODY_PIVOT_Y;
  root.add(bodyPivot);
  const body = new THREE.Group();
  body.position.y = -BODY_PIVOT_Y;
  bodyPivot.add(body);

  const paint = gloss(d.paint, 0x4a4436, 34);
  const shield = d.shield ? gloss(d.shield, 0x4a4436, 34) : paint;
  const dark = mat(palette.trim);
  const seat = mat(d.seat);
  const chrome = gloss(0xdcd8cf, 0xbab6ae, 60);
  const light = mat(0xfff6d8, 0x7a6d48);
  const tail = mat(0xff4a4a, 0x401010);
  const sign = mat(d.sign[0], d.sign[1]);
  const jacket = mat(d.jacket);
  const jeans = mat(0x3d4a66);
  const skin = mat(0xe0ac7e);
  const helmet = gloss(d.helmet, 0x606060, 50);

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
  add(hull([[0.15, 0.2, zR - 0.42], [0.15, 0.2, zR + 0.16], [0.13, 0.31, zR - 0.38], [0.13, 0.31, zR + 0.12]], seat));
  // floorboard
  add(box(0.36, 0.07, zR - zF - 0.62, dark, 0, -0.27, (zF + zR) / 2 + 0.04));
  // leg shield, slanted forward, with a chrome edge
  add(hull([[0.27, -0.3, zF + 0.32], [0.27, -0.3, zF + 0.4], [0.17, 0.5, zF + 0.22], [0.17, 0.5, zF + 0.3]], shield));
  add(hull([[0.05, -0.3, zF + 0.28], [0.05, 0.52, zF + 0.18], [0.05, -0.3, zF + 0.31], [0.05, 0.52, zF + 0.21]], chrome));
  // steering column, headset, handlebar, headlight
  add(hull([[0.05, 0.0, zF + 0.16], [0.05, 0.62, zF + 0.1], [0.05, 0.0, zF + 0.24], [0.05, 0.62, zF + 0.18]], dark));
  add(hull([[0.13, 0.58, zF + 0.04], [0.13, 0.58, zF + 0.26], [0.1, 0.72, zF + 0.08], [0.1, 0.72, zF + 0.24]], paint));
  add(box(0.7, 0.05, 0.05, chrome, 0, 0.7, zF + 0.2));
  add(box(0.12, 0.1, 0.04, light, 0, 0.64, zF + 0.03));
  add(box(0.12, 0.07, 0.04, tail, 0, 0.0, zR + 0.4));
  // rear rack: a box with the lit TAXI sign on top, or a spare wheel with a small sign above it
  const signAt = (y: number, z: number, w: number) => {
    const g = new THREE.BoxGeometry(w, 0.13, 0.16);
    g.translate(0, 0.065, 0); // origin at the base (the damage code tilts it about that point)
    const sm = add(new THREE.Mesh(g, sign));
    sm.position.set(0, y, z);
    sm.userData.sign = true;
  };
  if (d.rack === 'spare') {
    add(box(0.36, 0.03, 0.3, chrome, 0, 0.22, zR + 0.32));
    const tyre = new THREE.CylinderGeometry(0.2, 0.2, 0.1, 12).rotateX(Math.PI / 2);
    add(new THREE.Mesh(tyre, mat(palette.tire))).position.set(0, 0.1, zR + 0.46);
    const rim = new THREE.CylinderGeometry(0.12, 0.12, 0.11, 10).rotateX(Math.PI / 2);
    add(new THREE.Mesh(rim, d.whitewall ? mat(0xf1ede2) : chrome)).position.set(0, 0.1, zR + 0.46);
    signAt(0.24, zR + 0.3, 0.3);
  } else {
    add(box(0.42, 0.28, 0.34, d.rack === 'checkerBox' ? mat(0xf4f1e8) : paint, 0, 0.36, zR + 0.36));
    if (d.rack === 'checkerBox') {
      const ink = mat(0x1d1b22);
      for (let i = 0; i < 6; i++)
        for (const [row, y] of [
          [0, 0.33],
          [1, 0.39],
        ] as const)
          if ((i + row) % 2 === 0) {
            for (const sx of [-1, 1]) add(box(0.012, 0.06, 0.056, ink, sx * 0.212, y, zR + 0.36 - 0.14 + i * 0.056));
            add(box(0.07, 0.06, 0.012, ink, -0.175 + i * 0.07, y, zR + 0.532));
          }
    }
    signAt(0.5, zR + 0.36, 0.34);
  }
  if (d.pinstripe) {
    const ps = mat(d.pinstripe, 0x2a2010);
    for (const sx of [-1, 1]) {
      add(box(0.01, 0.015, 0.62, ps, sx * 0.272, -0.06, zR - 0.08));
      add(box(0.01, 0.015, 0.62, ps, sx * 0.272, 0.1, zR - 0.08));
    }
  }
  if (d.windscreen) {
    const glass = new THREE.MeshLambertMaterial({ color: 0xbfdcec, transparent: true, opacity: 0.45, depthWrite: false });
    const ws = add(new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), glass), true);
    ws.position.set(0, 0.88, zF + 0.1);
    ws.rotation.x = -0.35;
    (ws.material as THREE.Material).side = THREE.DoubleSide;
    for (const sx of [-1, 1]) add(box(0.02, 0.3, 0.02, chrome, sx * 0.21, 0.86, zF + 0.1), true);
  }
  if (d.mirrors) {
    for (const sx of [-1, 1]) {
      add(box(0.015, 0.16, 0.015, chrome, sx * 0.3, 0.8, zF + 0.2), true);
      const m = add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 10).rotateX(Math.PI / 2), chrome), true);
      m.position.set(sx * 0.3, 0.9, zF + 0.2);
    }
  }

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
  const hubMat = d.whitewall ? mat(0xf1ede2) : mat(0xb8b2a6);
  // whitewalls: a white ring around a chrome rim
  const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.36, wheelRadius * 0.36, 0.19, 10).rotateZ(Math.PI / 2);
  const rimMat = chrome;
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
      if (d.whitewall) spin.add(new THREE.Mesh(rimGeo, rimMat));
    }
    if (i === 0) {
      // front mudguard turns with the wheel
      pivot.add(hull([[0.11, wheelRadius + 0.02, -0.26], [0.11, wheelRadius + 0.02, 0.2], [0.09, wheelRadius + 0.12, -0.16], [0.09, wheelRadius + 0.12, 0.12], [0.11, 0.05, -0.33]], shield));
    }
    pivot.add(spin);
    root.add(pivot);
    wheelPivots.push(pivot);
    wheelSpins.push(spin);
  });

  return { root, bodyPivot, body, wheelPivots, wheelSpins, paint, wellTop: 9, paintColor: d.paint };
}
