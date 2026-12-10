import { vibrate } from '../game/Settings';
import { device, switchToTouch } from '../platform/device';
import type { Input, InputState } from '../input/Input';

type ButtonId = 'left' | 'right' | 'gas' | 'brake';

/**
 * On-screen buttons (landscape): steering bottom-left, gas + brake bottom-right.
 * Each active pointer is resolved to the button under it on every move, so a thumb
 * can slide from left to right without lifting. Multi-touch for steer + gas.
 */
export class TouchControls {
  readonly root: HTMLDivElement;
  private buttons = new Map<ButtonId, HTMLDivElement>();
  private pointers = new Map<number, ButtonId | null>();
  private visible = false;
  private enabled = true;

  constructor(private input: Input) {
    this.root = document.createElement('div');
    this.root.className = 'touch-controls hidden';
    this.root.innerHTML = `
      <div class="tc-btn tc-left" data-id="left"><span>◀</span></div>
      <div class="tc-btn tc-right" data-id="right"><span>▶</span></div>
      <div class="tc-btn tc-brake" data-id="brake"><span>BRAKE</span></div>
      <div class="tc-btn tc-gas" data-id="gas"><span>GAS</span></div>`;
    this.root.querySelectorAll<HTMLDivElement>('.tc-btn').forEach((el) => {
      this.buttons.set(el.dataset.id as ButtonId, el);
    });
    document.body.appendChild(this.root);

    const opts = { passive: false } as AddEventListenerOptions;
    window.addEventListener('pointerdown', (e) => this.onDown(e), opts);
    window.addEventListener('pointermove', (e) => this.onMove(e), opts);
    window.addEventListener('pointerup', (e) => this.onUp(e), opts);
    window.addEventListener('pointercancel', (e) => this.onUp(e), opts);

    if (device.touch) this.show();
  }

  show() {
    if (this.visible) return;
    this.visible = true;
    this.root.classList.toggle('hidden', !this.enabled);
    document.body.classList.add('touch-ui');
  }

  /** Buttons only show while driving (not in menus). */
  setEnabled(on: boolean) {
    this.enabled = on;
    this.root.classList.toggle('hidden', !(on && this.visible));
    if (!on) {
      this.pointers.clear();
      this.input.setTouch({ left: false, right: false, gas: false, brake: false, horn: false });
      for (const el of this.buttons.values()) el.classList.remove('pressed');
    }
  }

  private hit(x: number, y: number): ButtonId | null {
    for (const [id, el] of this.buttons) {
      const r = el.getBoundingClientRect();
      // Slightly generous hit boxes for thumbs.
      const pad = 12;
      if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return id;
    }
    return null;
  }

  private onDown(e: PointerEvent) {
    // menus pick up the touch hints the next time they are drawn
    if (e.pointerType === 'touch' && switchToTouch()) this.show();
    if (!this.visible || !this.enabled || e.pointerType === 'mouse') return;
    const id = this.hit(e.clientX, e.clientY);
    if (!id) return;
    e.preventDefault();
    this.pointers.set(e.pointerId, id);
    this.sync(id);
  }

  private onMove(e: PointerEvent) {
    if (!this.pointers.has(e.pointerId)) return;
    e.preventDefault();
    const prev = this.pointers.get(e.pointerId);
    const id = this.hit(e.clientX, e.clientY);
    // Only slide between steering buttons or between pedals, never steer → pedal.
    const sameGroup = (a: ButtonId | null | undefined, b: ButtonId | null) =>
      !a || !b || isSteer(a) === isSteer(b);
    if (id !== prev && sameGroup(prev, id)) {
      this.pointers.set(e.pointerId, id ?? prev ?? null);
      if (id) this.sync(id);
      else this.sync(null);
    }
  }

  private onUp(e: PointerEvent) {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    this.sync(null);
  }

  private sync(pressed: ButtonId | null) {
    const active = new Set<ButtonId>();
    for (const id of this.pointers.values()) if (id) active.add(id);
    const s: Partial<InputState> = {
      left: active.has('left'),
      right: active.has('right'),
      gas: active.has('gas'),
      brake: active.has('brake'),
    };
    this.input.setTouch(s);
    for (const [id, el] of this.buttons) el.classList.toggle('pressed', active.has(id));
    if (pressed) vibrate(8);
  }
}

function isSteer(id: ButtonId) {
  return id === 'left' || id === 'right';
}
