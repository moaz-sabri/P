/** Device-independent input; touch controls will feed the same object later. */
/**
 * Touch drag gain: slow drags stay precise, quick swipes turn further.
 * `speed` is in CSS pixels per millisecond.
 */
export function dragGain(speed: number): number {
  return 0.7 + Math.min(1.3, Math.max(0, speed - 0.15) * 1.1);
}

export class Input {
  private keys = new Set<string>();
  private jumpQueued = false;
  yaw = 0;
  pitch = -0.1;
  sensitivity = 0.0022;
  /** Analog stick from touch controls: x to the right, y forward, length <= 1. */
  stick = { x: 0, y: 0 };
  touchRun = false;
  /** Left stick of a gamepad, same axes as the touch stick. */
  pad = { x: 0, y: 0 };
  padRun = false;

  constructor(private readonly isActive: () => boolean) {
    window.addEventListener('keydown', (e) => {
      if (!this.isActive()) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) this.jumpQueued = true;
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.reset());
    window.addEventListener('mousemove', (e) => {
      if (this.isActive() && document.pointerLockElement) this.look(e.movementX, e.movementY);
    });
  }

  look(dx: number, dy: number): void {
    const limit = Math.PI / 2 - 0.02;
    this.yaw -= dx * this.sensitivity;
    this.pitch = Math.min(limit, Math.max(-limit, this.pitch - dy * this.sensitivity));
  }

  jump(): void {
    this.jumpQueued = true;
  }

  reset(): void {
    this.stick = { x: 0, y: 0 };
    this.pad = { x: 0, y: 0 };
    this.keys.clear();
    this.jumpQueued = false;
  }

  private axis(positive: string, negative: string): number {
    return Number(this.keys.has(positive)) - Number(this.keys.has(negative));
  }

  /** Raw wish for driving: throttle forward, steer to the right. */
  drive(): { throttle: number; steer: number } {
    this.jumpQueued = false;
    return {
      throttle: this.axis('KeyW', 'KeyS') + this.axis('ArrowUp', 'ArrowDown') + this.stick.y + this.pad.y,
      steer: this.axis('KeyD', 'KeyA') + this.axis('ArrowRight', 'ArrowLeft') + this.stick.x + this.pad.x,
    };
  }

  /** Movement wish rotated into world space by the current yaw. */
  intent(): { x: number; z: number; run: boolean; jump: boolean } {
    const forward = this.axis('KeyW', 'KeyS') + this.stick.y + this.pad.y;
    const right = this.axis('KeyD', 'KeyA') + this.stick.x + this.pad.x;
    // Keys give full speed; a partly pushed stick walks slower.
    const length = Math.max(1, Math.hypot(forward, right));
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const jump = this.jumpQueued;
    this.jumpQueued = false;
    return {
      x: (right * cos - forward * sin) / length,
      z: (-right * sin - forward * cos) / length,
      run: this.touchRun || this.padRun || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      jump,
    };
  }
}
