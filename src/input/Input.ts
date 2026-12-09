/**
 * Merged digital input from keyboard and on-screen touch buttons.
 * Values are raw (0/1); smoothing of steering happens in the vehicle.
 */
export interface InputState {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
  horn: boolean;
}

type Source = 'keys' | 'touch';

export class Input {
  private states: Record<Source, InputState> = {
    keys: emptyState(),
    touch: emptyState(),
  };
  /** Fired once on key-down for one-shot actions (pause, reset, debug). */
  onAction: (action: 'pause' | 'reset') => void = () => {};

  constructor() {
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => {
      this.states.keys = emptyState();
      this.states.touch = emptyState();
    });
  }

  setTouch(partial: Partial<InputState>) {
    Object.assign(this.states.touch, partial);
  }

  get state(): InputState {
    const k = this.states.keys;
    const t = this.states.touch;
    return {
      left: k.left || t.left,
      right: k.right || t.right,
      gas: k.gas || t.gas,
      brake: k.brake || t.brake,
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

function emptyState(): InputState {
  return { left: false, right: false, gas: false, brake: false, horn: false };
}
