import * as THREE from 'three';
import { audioConfig as cfg } from '../config/audio';
import { AudioEngine } from './AudioEngine';
import { samples } from './Samples';
import type { DistrictSound } from '../config/districts';

export interface AmbienceSpots {
  /** parks and plazas (pigeons) */
  pigeons: THREE.Vector3[];
  /** building sites and scaffolds (jackhammer) */
  construction: THREE.Vector3[];
  /** the billboard crossing (busier traffic bed) */
  centre: THREE.Vector3;
}

/**
 * City ambience on its own bus, from CC0 field recordings (see public/sfx/CREDITS.md):
 * a New York street bed that blends into a busy Times Square recording towards the centre,
 * distant sirens now and then, pigeons near parks and plazas, a jackhammer near building sites.
 * Point sounds are spatial (panned relative to the camera).
 */
export class Ambience {
  private ae = AudioEngine.instance;
  private ctx: AudioContext | null = null;
  private street!: GainNode;
  private square!: GainNode;
  private sirenIn = 6;
  private pigeonIn = 2;
  private buildIn = 1;
  private jackUntil = 0;
  private birds!: GainNode;
  private hornIn = 3;
  private gullIn = 2;
  private shipIn = 8;
  /** the district's sound profile (M6) */
  private sound: DistrictSound = { bed: 'city', horns: 4, sirens: 1, musicRate: 1, musicTone: 0 };

  constructor(private spots: AmbienceSpots) {
    this.ae.onReady(() => this.build());
  }

  private build() {
    const ctx = (this.ctx = this.ae.ctx!);
    const bus = this.ae.bus('ambience');
    this.street = ctx.createGain();
    this.street.gain.value = 0;
    this.street.connect(bus);
    this.square = ctx.createGain();
    this.square.gain.value = 0;
    this.square.connect(bus);
    this.birds = ctx.createGain();
    this.birds.gain.value = 0;
    this.birds.connect(bus);
    samples.whenLoaded('amb_street', () => samples.loop('amb_street', this.street));
    samples.whenLoaded('amb_square', () => samples.loop('amb_square', this.square));
    samples.whenLoaded('amb_birds', () => samples.loop('amb_birds', this.birds));
  }

  /** New district: its street bed, horns, sirens, gulls. */
  setSound(sound: DistrictSound) {
    this.sound = sound;
  }

  /** New district: new spots for pigeons, building sites and the busy centre. */
  setSpots(spots: AmbienceSpots) {
    this.spots = spots;
  }

  update(dt: number, listener: THREE.Vector3) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    // busier towards the centre
    const dc = Math.hypot(listener.x - this.spots.centre.x, listener.z - this.spots.centre.z);
    const busy = Math.max(0, 1 - dc / 200);
    const bed = this.sound.bed;
    const traffic = bed === 'city' ? 1 : bed === 'birds' ? 0.5 : 0.35;
    this.street.gain.setTargetAtTime(cfg.ambienceTraffic * traffic * (1 - 0.6 * busy), t, 0.5);
    this.square.gain.setTargetAtTime(bed === 'city' ? cfg.ambienceTraffic * 0.9 * busy : 0, t, 0.5);
    this.birds.gain.setTargetAtTime(bed === 'birds' ? cfg.ambienceBirds : 0, t, 0.8);

    // car horns somewhere in the streets
    this.hornIn -= dt;
    if (this.hornIn <= 0) {
      this.hornIn = (60 / Math.max(0.1, this.sound.horns)) * (0.5 + Math.random());
      if (this.sound.horns > 0) {
        const ang = Math.random() * Math.PI * 2;
        const d = 30 + Math.random() * 60;
        const name = Math.random() < 0.5 ? 'honk1' : 'honk2';
        this.point(name, new THREE.Vector3(listener.x + Math.cos(ang) * d, 1, listener.z + Math.sin(ang) * d), 10, cfg.ambienceHorn, 0.9 + Math.random() * 0.2, 0, 0.25 + Math.random() * 0.5);
      }
    }

    // harbour: gulls overhead, a ferry horn far out on the water
    if (bed === 'harbor') {
      this.gullIn -= dt;
      if (this.gullIn <= 0) {
        this.gullIn = 3 + Math.random() * 6;
        const ang = Math.random() * Math.PI * 2;
        const d = 15 + Math.random() * 35;
        this.point('gulls', new THREE.Vector3(listener.x + Math.cos(ang) * d, 12, listener.z + Math.sin(ang) * d), 12, cfg.ambienceGulls, 0.9 + Math.random() * 0.25);
      }
      this.shipIn -= dt;
      if (this.shipIn <= 0) {
        this.shipIn = 25 + Math.random() * 35;
        const ang = Math.random() * Math.PI * 2;
        this.point('shiphorn', new THREE.Vector3(listener.x + Math.cos(ang) * 160, 5, listener.z + Math.sin(ang) * 160), 60, cfg.ambienceShipHorn, 0.95 + Math.random() * 0.1);
      }
    }

    // distant sirens
    this.sirenIn -= dt;
    if (this.sirenIn <= 0) {
      const [a, b] = cfg.ambienceSirenEvery;
      this.sirenIn = (a + Math.random() * (b - a)) / Math.max(0.1, this.sound.sirens);
      const ang = Math.random() * Math.PI * 2;
      const d = 90 + Math.random() * 70;
      this.siren(new THREE.Vector3(listener.x + Math.cos(ang) * d, 8, listener.z + Math.sin(ang) * d));
    }

    // pigeons
    this.pigeonIn -= dt;
    if (this.pigeonIn <= 0) {
      this.pigeonIn = 2.5 + Math.random() * 4;
      const spot = nearest(this.spots.pigeons, listener, cfg.ambiencePigeonDist);
      if (spot) {
        const p = new THREE.Vector3(spot.x + (Math.random() - 0.5) * 20, 0.5, spot.z + (Math.random() - 0.5) * 20);
        this.point(Math.random() < 0.7 ? 'coo' : 'wings', p, 3, 0.6, 0.9 + Math.random() * 0.25);
      }
    }

    // construction
    this.buildIn -= dt;
    if (this.buildIn <= 0) {
      this.buildIn = 1.5 + Math.random() * 3;
      const spot = nearest(this.spots.construction, listener, cfg.ambienceConstructionDist);
      if (spot && t > this.jackUntil && Math.random() < 0.6) {
        const p = new THREE.Vector3(spot.x, 3 + Math.random() * 6, spot.z);
        const dur = 1 + Math.random() * 2.5;
        const len = samples.duration('jackhammer');
        this.point('jackhammer', p, 8, 0.7, 0.95 + Math.random() * 0.1, Math.random() * Math.max(0, len - dur), dur);
        this.jackUntil = t + dur + 0.5;
      }
    }
  }

  // ---------------------------------------------------------------- sounds
  private panner(at: THREE.Vector3, ref = 6) {
    const p = this.ae.createPanner('ambience');
    p.refDistance = ref;
    p.positionX.value = at.x;
    p.positionY.value = at.y;
    p.positionZ.value = at.z;
    return p;
  }

  private point(name: 'coo' | 'wings' | 'jackhammer' | 'siren' | 'honk1' | 'honk2' | 'gulls' | 'shiphorn', at: THREE.Vector3, ref: number, gain: number, rate = 1, offset = 0, duration?: number) {
    const p = this.panner(at, ref);
    const src = samples.play(name, { dest: p, gain, rate, offset, duration });
    if (src) src.addEventListener('ended', () => p.disconnect());
    else p.disconnect();
    return { src, panner: p };
  }

  /** A siren driving past far away, muffled by distance. */
  private siren(at: THREE.Vector3) {
    const ctx = this.ctx!;
    const { src, panner } = this.point('siren', at, 40, 0.5, 0.95 + Math.random() * 0.1);
    if (!src) return;
    // slow drift, as if driving past
    panner.positionX.linearRampToValueAtTime(at.x + (Math.random() - 0.5) * 60, ctx.currentTime + samples.duration('siren'));
  }
}

function nearest(list: THREE.Vector3[], to: THREE.Vector3, max: number) {
  let best: THREE.Vector3 | null = null;
  let bd = max;
  for (const v of list) {
    const d = Math.hypot(v.x - to.x, v.z - to.z);
    if (d < bd) {
      bd = d;
      best = v;
    }
  }
  return best;
}
