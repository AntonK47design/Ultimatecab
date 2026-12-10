import * as THREE from 'three';
import { lightingConfig as cfg } from '../config/lighting';

/**
 * Window atlas for the brick and stone buildings, drawn once at start (no image files).
 *
 * 4 × 2 cells of one window bay each (3.2 m × 3.6 m on the wall):
 *  - top row: upper-floor windows (dark glass with a sky reflection, lit, curtains, blinds),
 *    each with a lintel, a dark reveal, a cross mullion and a sill;
 *  - bottom row: ground-floor fronts (lit shop window, glass door, roll-down shutter, café).
 * The wall is light grey so a stone lintel and sill can be brighter; the building colour
 * (vertex colour) tints everything.
 *
 * The facade shader (facadeMaterial) picks a cell per window bay from a hash of the bay,
 * the ground floor (wall height below 3.6 m) uses the bottom row. Roofs carry v < 0 and get
 * plain wall.
 */
const CELL = 128;
const WALL = '#ececec';

function speckle(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rnd: () => number) {
  for (let i = 0; i < (w * h) / 30; i++) {
    g.fillStyle = `rgba(0,0,0,${0.025 + rnd() * 0.035})`;
    g.fillRect(x + rnd() * w, y + rnd() * h, 1 + rnd() * 2, 1);
  }
}

function upper(g: CanvasRenderingContext2D, ox: number, kind: number, rnd: () => number) {
  const oy = 0;
  g.fillStyle = WALL;
  g.fillRect(ox, oy, CELL, CELL);
  speckle(g, ox, oy, CELL, CELL, rnd);
  // opening
  const x0 = ox + 30;
  const x1 = ox + 98;
  const y0 = oy + 24;
  const y1 = oy + 100;
  // stone lintel and sill (brighter than the wall)
  g.fillStyle = '#ffffff';
  g.fillRect(x0 - 5, y0 - 10, x1 - x0 + 10, 9);
  g.fillRect(x0 - 6, y1, x1 - x0 + 12, 6);
  g.fillStyle = 'rgba(0,0,0,0.16)';
  g.fillRect(x0 - 6, y1 + 6, x1 - x0 + 12, 3);
  // glass
  const w = x1 - x0;
  const h = y1 - y0;
  if (kind === 1) {
    const l = g.createLinearGradient(0, y0, 0, y1);
    l.addColorStop(0, '#ffe3a6');
    l.addColorStop(1, '#f0b85e');
    g.fillStyle = l;
    g.fillRect(x0, y0, w, h);
    g.fillStyle = 'rgba(120,70,30,0.45)'; // a shelf and a lamp shade inside
    g.fillRect(x0 + 6, y1 - 22, w - 30, 22);
    g.fillRect(x1 - 22, y0 + 18, 12, 8);
  } else {
    const l = g.createLinearGradient(0, y0, 0, y1);
    l.addColorStop(0, '#6f7c96');
    l.addColorStop(1, '#3b4356');
    g.fillStyle = l;
    g.fillRect(x0, y0, w, h);
    // sky reflection streak
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.beginPath();
    g.moveTo(x0 + 8, y0);
    g.lineTo(x0 + 26, y0);
    g.lineTo(x0 + 4, y1);
    g.lineTo(x0, y1);
    g.lineTo(x0, y0 + 20);
    g.fill();
    if (kind === 2) {
      // curtains drawn to the sides
      const c = ['#d8b49a', '#b9c7a3', '#e3d2b4', '#c99aa6'][Math.floor(rnd() * 4)];
      g.fillStyle = c;
      g.fillRect(x0, y0, 16, h);
      g.fillRect(x1 - 16, y0, 16, h);
      g.fillStyle = 'rgba(0,0,0,0.12)';
      for (let i = 0; i < 4; i++) {
        g.fillRect(x0 + 3 + i * 4, y0, 1, h);
        g.fillRect(x1 - 15 + i * 4, y0, 1, h);
      }
    } else if (kind === 3) {
      // blinds half down
      const bh = h * (0.35 + rnd() * 0.25);
      g.fillStyle = '#e4ddcf';
      g.fillRect(x0, y0, w, bh);
      g.fillStyle = 'rgba(0,0,0,0.12)';
      for (let y = y0 + 4; y < y0 + bh; y += 5) g.fillRect(x0, y, w, 1);
    }
  }
  // reveal: the opening's top and left edge in shadow (depth)
  g.fillStyle = 'rgba(20,22,30,0.55)';
  g.fillRect(x0, y0, w, 6);
  g.fillRect(x0, y0, 4, h);
  g.fillStyle = 'rgba(20,22,30,0.25)';
  g.fillRect(x1 - 3, y0, 3, h);
  // cross mullion
  g.fillStyle = '#f6f3ec';
  g.fillRect(x0 + w / 2 - 2, y0 + 6, 4, h - 6);
  g.fillRect(x0 + 4, y0 + h * 0.36, w - 4, 4);
}

function ground(g: CanvasRenderingContext2D, ox: number, kind: number, rnd: () => number) {
  const oy = CELL;
  g.fillStyle = WALL;
  g.fillRect(ox, oy, CELL, CELL);
  speckle(g, ox, oy, CELL, CELL, rnd);
  // fascia over the front and a stone plinth at the bottom
  g.fillStyle = '#ffffff';
  g.fillRect(ox + 4, oy + 10, CELL - 8, 8);
  g.fillStyle = '#9a968f';
  g.fillRect(ox, oy + 120, CELL, 8);
  const x0 = ox + 10;
  const x1 = ox + CELL - 10;
  const y0 = oy + 24;
  const y1 = oy + 120;
  const w = x1 - x0;
  const h = y1 - y0;
  if (kind === 2) {
    // roll-down shutter
    g.fillStyle = '#a7abb2';
    g.fillRect(x0, y0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = y0 + 3; y < y1; y += 4) g.fillRect(x0, y, w, 1);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(x0, y0, w, 5);
  } else {
    const lit = kind === 0 || kind === 3;
    const l = g.createLinearGradient(0, y0, 0, y1);
    l.addColorStop(0, lit ? '#ffe6b0' : '#62708a');
    l.addColorStop(1, lit ? '#e9b56a' : '#343b4c');
    g.fillStyle = l;
    g.fillRect(x0, y0, w, h);
    if (kind === 0) {
      // display shelves with goods
      for (const y of [y0 + 34, y0 + 62]) {
        g.fillStyle = 'rgba(90,60,40,0.55)';
        g.fillRect(x0 + 6, y, w - 12, 3);
        for (let x = x0 + 8; x < x1 - 10; x += 9 + rnd() * 6) {
          g.fillStyle = ['#c8453a', '#2f6f6a', '#3b4f8c', '#e0b13a', '#f3efe6'][Math.floor(rnd() * 5)];
          const ih = 6 + rnd() * 12;
          g.fillRect(x, y - ih, 5 + rnd() * 3, ih);
        }
      }
    } else if (kind === 1) {
      // glass door in the middle with a push bar
      g.fillStyle = '#2b2a30';
      g.fillRect(ox + 50, y0, 28, h);
      g.fillStyle = '#4e5a70';
      g.fillRect(ox + 53, y0 + 4, 22, h - 8);
      g.fillStyle = '#d9d4c7';
      g.fillRect(ox + 54, y0 + 50, 20, 3);
    } else {
      // café: small panes, tables inside
      g.fillStyle = 'rgba(80,50,30,0.5)';
      for (const x of [x0 + 18, x0 + 60]) {
        g.fillRect(x, y1 - 28, 22, 4);
        g.fillRect(x + 9, y1 - 24, 4, 24);
      }
    }
    // sky reflection
    g.fillStyle = 'rgba(255,255,255,0.16)';
    g.beginPath();
    g.moveTo(x0 + 14, y0);
    g.lineTo(x0 + 40, y0);
    g.lineTo(x0 + 10, y1);
    g.lineTo(x0, y1);
    g.lineTo(x0, y0 + 28);
    g.fill();
    // frame and mullions
    g.fillStyle = '#2b2a30';
    g.fillRect(x0, y0, w, 4);
    g.fillRect(x0, y0, 3, h);
    g.fillRect(x1 - 3, y0, 3, h);
    if (kind === 3) for (let x = x0 + w / 4; x < x1 - 4; x += w / 4) g.fillRect(x - 1, y0, 3, h);
    g.fillRect(x0, y0 + 20, w, 2);
  }
}

let atlas: THREE.CanvasTexture | null = null;
export function facadeAtlas() {
  if (atlas) return atlas;
  const c = document.createElement('canvas');
  c.width = CELL * 4;
  c.height = CELL * 2;
  const g = c.getContext('2d')!;
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 4; k++) {
    upper(g, k * CELL, k, rnd);
    ground(g, k * CELL, k, rnd);
  }
  atlas = new THREE.CanvasTexture(c);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 8;
  atlas.generateMipmaps = true;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.magFilter = THREE.LinearFilter;
  return atlas;
}

/**
 * Wall material of the brick and stone buildings: the window atlas with a varied window per bay,
 * shop fronts on the ground floor, and the ground shade (darker towards the pavement).
 */
export function facadeMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, map: facadeAtlas() });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uShade = { value: new THREE.Vector2(cfg.wallShade, cfg.wallShadeHeight) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vShadeY;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvShadeY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vShadeY;\nuniform vec2 uShade;')
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
        vec2 cell = floor(vMapUv);
        vec2 fc = fract(vMapUv);
        float hh = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
        vec2 auv;
        if (cell.y < -0.5) auv = vec2(0.006, 0.6); // roofs: plain wall
        else if (cell.y < 0.5) auv = vec2((fc.x + floor(hh * 4.0)) * 0.25, fc.y * 0.5);
        else {
          float k = hh < 0.48 ? 0.0 : hh < 0.58 ? 1.0 : hh < 0.82 ? 2.0 : 3.0;
          auv = vec2((fc.x + k) * 0.25, 0.5 + fc.y * 0.5);
        }
        vec2 sc = vec2(0.25, 0.5);
        diffuseColor *= textureGrad(map, auv, dFdx(vMapUv) * sc, dFdy(vMapUv) * sc);
        #endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float shadeK = smoothstep(0.0, uShade.y, vShadeY);
        diffuseColor.rgb *= mix(1.0 - uShade.x, 1.0, shadeK * shadeK) * (1.0 + 0.0025 * clamp(vShadeY - uShade.y, 0.0, 40.0));`,
      );
  };
  m.customProgramCacheKey = () => 'facadeAtlas';
  return m;
}

// ------------------------------------------------------------------ glass towers

/**
 * Curtain wall atlas, 4 × 2 cells like the window atlas. Alpha is a mask (not transparency):
 * 1 = clear glass that mirrors the sky, 0.75 = glass with something behind it,
 * 0.5 = metal (mullions, spandrel panels). It never reaches the screen's alpha.
 */
function glassCell(g: CanvasRenderingContext2D, ox: number, oy: number, kind: number, lobby: boolean, rnd: () => number) {
  const metal = 'rgba(92,104,120,0.5)';
  g.clearRect(ox, oy, CELL, CELL);
  g.fillStyle = metal;
  g.fillRect(ox, oy, CELL, CELL);
  const x0 = ox + 4;
  const x1 = ox + CELL - 4;
  const y0 = oy + (lobby ? 14 : 4);
  const y1 = oy + (lobby ? CELL - 6 : 100);
  const w = x1 - x0;
  const h = y1 - y0;
  // the pane: dark blue-grey, reflections are added in the shader
  const l = g.createLinearGradient(0, y0, 0, y1);
  l.addColorStop(0, 'rgba(96,116,142,1)');
  l.addColorStop(1, 'rgba(52,66,88,1)');
  g.fillStyle = l;
  g.fillRect(x0, y0, w, h);
  if (lobby) {
    // lobby: warm light inside, a revolving door, tall panes
    g.fillStyle = 'rgba(214,204,182,0.75)';
    g.fillRect(x0, y0 + h * 0.3, w, h * 0.7);
    g.fillStyle = 'rgba(60,62,70,0.75)';
    g.fillRect(ox + 44, y1 - 56, 40, 56);
    g.fillStyle = 'rgba(150,170,190,0.75)';
    g.fillRect(ox + 48, y1 - 52, 14, 52);
    g.fillRect(ox + 66, y1 - 52, 14, 52);
    g.fillStyle = metal;
    for (const x of [x0 + w / 3, x0 + (2 * w) / 3]) g.fillRect(x - 2, y0, 4, h);
    g.fillRect(x0, y0, w, 5);
    return;
  }
  if (kind === 1) {
    // office with the lights on: ceiling strip, desks and screens
    g.fillStyle = 'rgba(244,238,214,0.75)';
    g.fillRect(x0, y0, w, h);
    g.fillStyle = 'rgba(255,255,240,0.75)';
    g.fillRect(x0 + 10, y0 + 6, w - 20, 5);
    g.fillStyle = 'rgba(90,96,110,0.75)';
    for (let x = x0 + 8; x < x1 - 20; x += 30 + rnd() * 8) {
      g.fillRect(x, y1 - 26, 24, 4);
      g.fillRect(x + 6, y1 - 38, 10, 10);
    }
  } else if (kind === 2) {
    // blinds down most of the way
    const bh = h * (0.5 + rnd() * 0.35);
    g.fillStyle = 'rgba(214,218,222,0.75)';
    g.fillRect(x0, y0, w, bh);
    g.fillStyle = 'rgba(160,166,174,0.75)';
    for (let y = y0 + 3; y < y0 + bh; y += 4) g.fillRect(x0, y, w, 1);
  } else if (kind === 3) {
    // a darker tint
    g.fillStyle = 'rgba(40,52,70,1)';
    g.fillRect(x0, y0, w, h);
  }
  // mullions: one vertical in the middle, the transom near the top
  g.fillStyle = metal;
  g.fillRect(ox + CELL / 2 - 2, y0, 4, h);
  g.fillRect(x0, y0 + 16, w, 3);
}

let glassAtlasTex: THREE.CanvasTexture | null = null;
function glassAtlas() {
  if (glassAtlasTex) return glassAtlasTex;
  const c = document.createElement('canvas');
  c.width = CELL * 4;
  c.height = CELL * 2;
  const g = c.getContext('2d')!;
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 4; k++) {
    glassCell(g, k * CELL, 0, k, false, rnd);
    glassCell(g, k * CELL, CELL, k, true, rnd);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.premultiplyAlpha = false;
  t.anisotropy = 8;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  glassAtlasTex = t;
  return t;
}

/**
 * Glass towers: the curtain wall atlas (varied per bay, a lobby on the ground floor) and a
 * view-dependent mirror of the sky above and the street below, strongest at grazing angles,
 * so the reflections move as the camera drives past. No environment map needed.
 */
export function glassMaterial(skyTop: number, skyBottom: number) {
  const m = new THREE.MeshPhongMaterial({ vertexColors: true, map: glassAtlas(), specular: 0x9aaabb, shininess: 80 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uShade = { value: new THREE.Vector2(cfg.wallShade * 0.7, cfg.wallShadeHeight) };
    sh.uniforms.uSkyTop = { value: new THREE.Color(skyTop) };
    sh.uniforms.uSkyLow = { value: new THREE.Color(skyBottom) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vShadeY;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvShadeY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vShadeY;\nuniform vec2 uShade;\nuniform vec3 uSkyTop;\nuniform vec3 uSkyLow;\nfloat glassMask = 0.0;\nfloat cellHash = 0.0;')
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
        vec2 cell = floor(vMapUv);
        vec2 fc = fract(vMapUv);
        cellHash = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
        vec2 auv;
        if (cell.y < -0.5) auv = vec2(0.004, 0.52); // roofs: metal
        else if (cell.y < 0.5) auv = vec2((fc.x + floor(cellHash * 4.0)) * 0.25, fc.y * 0.5);
        else {
          float k = cellHash < 0.62 ? 0.0 : cellHash < 0.72 ? 1.0 : cellHash < 0.86 ? 2.0 : 3.0;
          auv = vec2((fc.x + k) * 0.25, 0.5 + fc.y * 0.5);
        }
        vec2 sc = vec2(0.25, 0.5);
        vec4 tx = textureGrad(map, auv, dFdx(vMapUv) * sc, dFdy(vMapUv) * sc);
        diffuseColor.rgb *= tx.rgb;
        glassMask = clamp((tx.a - 0.5) * 2.0, 0.0, 1.0);
        #endif`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float shadeK = smoothstep(0.0, uShade.y, vShadeY);
        diffuseColor.rgb *= mix(1.0 - uShade.x, 1.0, shadeK * shadeK);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 V = normalize(vViewPosition);
          vec3 R = inverseTransformDirection(reflect(V, normal), viewMatrix);
          float up = R.y;
          vec3 horizon = mix(uSkyTop, uSkyLow, 0.35);
          vec3 sky = mix(horizon, uSkyTop * 0.92, smoothstep(0.0, 0.5, up));
          // below the horizon: the street and the buildings opposite, darker
          vec3 env = up > 0.0 ? sky : mix(horizon * 0.6, vec3(0.16, 0.17, 0.2), smoothstep(0.0, -0.35, up));
          // the glass is tinted (building colour), and neighbouring towers break up the mirror
          env = mix(env, env * vColor.rgb * 1.5, 0.6);
          env *= 0.8 + 0.32 * cellHash;
          float fres = 0.35 + 0.6 * pow(1.0 - clamp(dot(-V, normal), 0.0, 1.0), 3.0);
          float k = glassMask * (glassMask > 0.9 ? fres : fres * 0.35);
          outgoingLight = mix(outgoingLight, env, k);
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'glassTower';
  return m;
}
