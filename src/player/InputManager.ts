import { CONFIG } from '../config';

/**
 * Handles keyboard, mouse look (Pointer Lock), and edge-triggered actions.
 */
export class InputManager {
  public reserved='';
  private readonly keysDown = new Set<string>();
  private readonly keysJustPressed = new Set<string>();

  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private pointerLocked = false;
  private leftMouseDown = false;

  private readonly canvas: HTMLCanvasElement;
  private readonly onPointerLockChangeCallbacks: Array<(locked: boolean) => void> = [];
  private readonly onDebugToggleCallbacks: Array<() => void> = [];
  private readonly onBloomToggleCallbacks: Array<() => void> = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    this.bindEvents();
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
  }

  public requestPointerLock(): void {
    if (document.pointerLockElement !== this.canvas) {
      this.canvas.requestPointerLock?.()?.catch(() => { /* Drag look remains available. */ });
    }
  }

  public isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  public onPointerLockChange(cb: (locked: boolean) => void): void {
    this.onPointerLockChangeCallbacks.push(cb);
  }

  public onDebugToggle(cb: () => void): void {
    this.onDebugToggleCallbacks.push(cb);
  }

  public onBloomToggle(cb: () => void): void {
    this.onBloomToggleCallbacks.push(cb);
  }

  public isKeyDown(code: string): boolean {
    return code!==this.reserved && this.keysDown.has(code);
  }

  public isShiftDown(): boolean {
    return this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight');
  }

  public isLeftMouseDown(): boolean {
    return this.leftMouseDown;
  }

  /**
   * Swing input: Left Mouse Button (hold) OR KeyF (hold) for MacBook trackpad convenience.
   */
  public isSwingHeld(): boolean {
    return this.leftMouseDown || this.isKeyDown('KeyF');
  }

  /**
   * Returns true once per key press (until consumeFrameInputs is called).
   */
  public wasKeyJustPressed(code: string): boolean {
    return this.keysJustPressed.has(code);
  }

  /**
   * Reads accumulated mouse look deltas (scaled by sensitivity) and resets them.
   */
  public consumeMouseDelta(out: { x: number; y: number }): void {
    out.x = this.mouseDeltaX * CONFIG.camera.mouseSensitivity;
    out.y = this.mouseDeltaY * CONFIG.camera.mouseSensitivity;
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
  }

  public reset(): void {
    this.handleBlur();
    this.mouseDeltaX = this.mouseDeltaY = 0;
  }

  public endFrame(): void {
    this.keysJustPressed.clear();
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    // Support both F3 (Fn+F3 on Mac) and Backquote (`) for Mac convenience
    if (e.code === 'F3' || e.code === 'Backquote') {
      e.preventDefault();
      if (!e.repeat) {
        for (const cb of this.onDebugToggleCallbacks) cb();
      }
      return;
    }

    if (e.code === 'KeyB' && !e.repeat) {
      for (const cb of this.onBloomToggleCallbacks) cb();
      return;
    }

    // Prevent page scroll on Space while playing
    if (e.code === 'Space' && this.pointerLocked) {
      e.preventDefault();
    }

    if (!e.repeat && !this.keysDown.has(e.code)) {
      this.keysJustPressed.add(e.code);
    }
    this.keysDown.add(e.code);
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private readonly handleBlur = (): void => {
    this.keysDown.clear();
    this.keysJustPressed.clear();
    this.leftMouseDown = false;
  };

  private readonly handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
    if (!this.pointerLocked) {
      this.keysDown.clear();
      this.leftMouseDown = false;
      this.mouseDeltaX = 0;
      this.mouseDeltaY = 0;
    }
    for (const cb of this.onPointerLockChangeCallbacks) {
      cb(this.pointerLocked);
    }
  };

  private readonly handleMouseMove = (e: MouseEvent): void => {
    if (!this.pointerLocked && !(e.buttons & 2)) return;
    // Guard against occasional huge browser spike on pointer lock enter
    const dx = Math.abs(e.movementX) < 300 ? e.movementX : 0;
    const dy = Math.abs(e.movementY) < 300 ? e.movementY : 0;
    this.mouseDeltaX += dx;
    this.mouseDeltaY += dy;
  };

  private readonly handleMouseDown = (e: MouseEvent): void => {
    if (e.target !== this.canvas && !this.pointerLocked) return;
    if (e.button === 0) {
      this.leftMouseDown = true;
    }
  };

  private readonly handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.leftMouseDown = false;
    }
  };
}
