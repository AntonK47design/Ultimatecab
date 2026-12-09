import { usesPageVisibility } from '../platform/device';
import { device } from '../platform/device';

/**
 * Merged digital input from keyboard, mouse and on-screen touch buttons: every device maps
 * to the same actions (gas, brake, steer, horn). Keys use KeyboardEvent.code, so WASD works
 * on any keyboard layout. Mouse (desktop only, YouTube requires it): hold the left button for
 * gas, the right button for brake, and point left or right of the screen centre to steer.
 * Values are raw (0/1); smoothing of steering happens in the vehicle.
 */
export interface InputState {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
  horn: boolean;
}

type Source = 'keys' | 'touch' | 'mouse';

export class Input {
  private states: Record<Source, InputState> = {
    keys: emptyState(),
    touch: emptyState(),
    mouse: emptyState(),
  };
  /** mouse driving only while the game takes input (set by the game) */
  mouseEnabled = false;
  private mouseX = 0.5;
  private mouseButtons = 0;
  /** Fired once on key-down for one-shot actions (pause, reset, debug). */
  onAction: (action: 'pause' | 'reset') => void = () => {};

  constructor() {
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.reset());
    if (usesPageVisibility()) document.addEventListener('visibilitychange', () => this.reset());
  }

  /** Forget everything held down (after pause, ads, tab switch): the taxi must not drive on by itself. */
  reset() {
    this.states.keys = emptyState();
    this.states.touch = emptyState();
    this.states.mouse = emptyState();
    this.mouseButtons = 0;
  }

  /** Mouse driving on the game canvas (pointer events of type mouse; touch has its own buttons). */
  attachMouse(el: HTMLElement) {
    const update = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || device.touch) return;
      this.mouseX = e.clientX / Math.max(1, window.innerWidth);
      this.mouseButtons = this.mouseEnabled ? e.buttons : 0;
      const m = this.states.mouse;
      const held = (this.mouseButtons & 3) !== 0;
      m.gas = (this.mouseButtons & 1) !== 0 && (this.mouseButtons & 2) === 0;
      m.brake = (this.mouseButtons & 2) !== 0;
      // steering only while a button is held, so a resting mouse never steers keyboard players
      m.left = held && this.mouseX < 0.5 - MOUSE_DEAD;
      m.right = held && this.mouseX > 0.5 + MOUSE_DEAD;
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') el.setPointerCapture?.(e.pointerId);
      update(e);
    });
    el.addEventListener('pointermove', update);
    el.addEventListener('pointerup', update);
    el.addEventListener('pointercancel', () => (this.states.mouse = emptyState()));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  setTouch(partial: Partial<InputState>) {
    Object.assign(this.states.touch, partial);
  }

  get state(): InputState {
    const k = this.states.keys;
    const t = this.states.touch;
    const m = this.mouseEnabled ? this.states.mouse : NO_MOUSE;
    return {
      left: k.left || t.left || m.left,
      right: k.right || t.right || m.right,
      gas: k.gas || t.gas || m.gas,
      brake: k.brake || t.brake || m.brake,
      horn: k.horn || t.horn,
    };
  }

  private onKey(e: KeyboardEvent, down: boolean) {
    const k = this.states.keys;
    // Do not swallow typing inside debug panel inputs.
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    switch (e.code) {
      case 'KeyA':
      case 'ArrowLeft':
        k.left = down;
        break;
      case 'KeyD':
      case 'ArrowRight':
        k.right = down;
        break;
      case 'KeyW':
      case 'ArrowUp':
        k.gas = down;
        break;
      case 'KeyS':
      case 'ArrowDown':
        k.brake = down;
        break;
      case 'Space':
        k.horn = down;
        break;
      case 'KeyP': // not Esc: browsers reserve it for leaving full screen
        if (down && !e.repeat) this.onAction('pause');
        break;
      case 'KeyR':
        if (down && !e.repeat) this.onAction('reset');
        break;
      default:
        return;
    }
    e.preventDefault();
  }
}

/** half width of the centre zone where the mouse does not steer (fraction of the screen) */
const MOUSE_DEAD = 0.07;
const NO_MOUSE: InputState = { left: false, right: false, gas: false, brake: false, horn: false };

function emptyState(): InputState {
  return { left: false, right: false, gas: false, brake: false, horn: false };
}
