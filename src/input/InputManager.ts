export interface InputState {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  handbrake: boolean;
  cameraOrbitX: number; // delta radians this frame
  cameraOrbitY: number; // delta radians this frame
  cameraZoomDelta: number;
  // Free camera axes
  freeForward: number;
  freeRight: number;
  freeUp: number;
  freeBoost: boolean;
  // Edge-triggered actions
  toggleCamera: boolean;
  toggleHeadlights: boolean;
  toggleLeftIndicator: boolean;
  toggleRightIndicator: boolean;
  toggleHazards: boolean;
  toggleDoors: boolean;
  toggleMirrors: boolean;
  toggleLift: boolean;
  toggleDiffLock: boolean;
  resetVehicle: boolean;
  togglePause: boolean;
  cycleWeather: boolean;
  togglePerf: boolean;
  gamepadConnected: boolean;
  gamepadName: string;
}

export class InputManager {
  private keys = new Set<string>();
  private queuedActions = new Set<string>();
  private pointerDown = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private orbitDeltaX = 0;
  private orbitDeltaY = 0;
  private zoomDelta = 0;
  private prevGamepadButtons: boolean[] = [];

  public readonly state: InputState = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    cameraOrbitX: 0,
    cameraOrbitY: 0,
    cameraZoomDelta: 0,
    freeForward: 0,
    freeRight: 0,
    freeUp: 0,
    freeBoost: false,
    toggleCamera: false,
    toggleHeadlights: false,
    toggleLeftIndicator: false,
    toggleRightIndicator: false,
    toggleHazards: false,
    toggleDoors: false,
    toggleMirrors: false,
    toggleLift: false,
    toggleDiffLock: false,
    resetVehicle: false,
    togglePause: false,
    cycleWeather: false,
    togglePerf: false,
    gamepadConnected: false,
    gamepadName: '',
  };

  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.bindEvents();
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: true });
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) {
      return;
    }
    const code = e.code;
    const isFirstPress = !this.keys.has(code);
    this.keys.add(code);

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (isFirstPress) {
      switch (code) {
        case 'KeyC':
          this.queuedActions.add('toggleCamera');
          break;
        case 'KeyL':
          this.queuedActions.add('toggleHeadlights');
          break;
        case 'KeyQ':
          this.queuedActions.add('toggleLeftIndicator');
          break;
        case 'KeyE':
          this.queuedActions.add('toggleRightIndicator');
          break;
        case 'KeyX':
          this.queuedActions.add('toggleHazards');
          break;
        case 'KeyF':
          this.queuedActions.add('toggleDoors');
          break;
        case 'KeyM':
          this.queuedActions.add('toggleMirrors');
          break;
        case 'KeyH':
          this.queuedActions.add('toggleLift');
          break;
        case 'KeyG':
          this.queuedActions.add('toggleDiffLock');
          break;
        case 'KeyR':
          this.queuedActions.add('resetVehicle');
          break;
        case 'Escape':
          this.queuedActions.add('togglePause');
          break;
        case 'KeyT':
          this.queuedActions.add('cycleWeather');
          break;
        case 'KeyP':
          this.queuedActions.add('togglePerf');
          break;
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.pointerDown = false;
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button === 0 || e.button === 2) {
      this.pointerDown = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.pointerDown) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.orbitDeltaX += dx * 0.0055;
    this.orbitDeltaY += dy * 0.0045;
  };

  private onPointerUp = (): void => {
    this.pointerDown = false;
  };

  private onWheel = (e: WheelEvent): void => {
    this.zoomDelta += e.deltaY * 0.004;
  };

  triggerAction(action: string): void {
    this.queuedActions.add(action);
  }

  poll(dt: number, freeCamActive: boolean): InputState {
    const s = this.state;

    // Reset edge-triggered flags
    s.toggleCamera = this.queuedActions.has('toggleCamera');
    s.toggleHeadlights = this.queuedActions.has('toggleHeadlights');
    s.toggleLeftIndicator = !freeCamActive && this.queuedActions.has('toggleLeftIndicator');
    s.toggleRightIndicator = !freeCamActive && this.queuedActions.has('toggleRightIndicator');
    s.toggleHazards = this.queuedActions.has('toggleHazards');
    s.toggleDoors = this.queuedActions.has('toggleDoors');
    s.toggleMirrors = this.queuedActions.has('toggleMirrors');
    s.toggleLift = this.queuedActions.has('toggleLift');
    s.toggleDiffLock = this.queuedActions.has('toggleDiffLock');
    s.resetVehicle = this.queuedActions.has('resetVehicle');
    s.togglePause = this.queuedActions.has('togglePause');
    s.cycleWeather = this.queuedActions.has('cycleWeather');
    s.togglePerf = this.queuedActions.has('togglePerf');
    this.queuedActions.clear();

    // Keyboard axes
    const kForward = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const kBack = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const kLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    const kRight = this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;
    const kHandbrake = this.keys.has('Space');

    let throttle = freeCamActive ? 0 : kForward;
    let brake = freeCamActive ? 0 : kBack;
    let steer = freeCamActive ? 0 : kRight - kLeft;
    let handbrake = freeCamActive ? false : kHandbrake;

    s.freeForward = freeCamActive ? kForward - kBack : 0;
    s.freeRight = freeCamActive ? kRight - kLeft : 0;
    s.freeUp = freeCamActive
      ? (this.keys.has('KeyE') ? 1 : 0) - (this.keys.has('KeyQ') ? 1 : 0)
      : 0;
    s.freeBoost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    s.cameraOrbitX = this.orbitDeltaX;
    s.cameraOrbitY = this.orbitDeltaY;
    s.cameraZoomDelta = this.zoomDelta;
    this.orbitDeltaX = 0;
    this.orbitDeltaY = 0;
    this.zoomDelta = 0;

    // Gamepad API polling
    const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
    let activePad: Gamepad | null = null;
    for (let i = 0; i < gamepads.length; i++) {
      if (gamepads[i] && gamepads[i]!.connected) {
        activePad = gamepads[i];
        break;
      }
    }

    if (activePad) {
      s.gamepadConnected = true;
      s.gamepadName = activePad.id;

      const deadzone = (v: number, dz = 0.12): number => {
        if (Math.abs(v) < dz) return 0;
        return (Math.sign(v) * (Math.abs(v) - dz)) / (1 - dz);
      };

      const stickX = deadzone(activePad.axes[0] ?? 0, 0.12);
      const rightX = deadzone(activePad.axes[2] ?? 0, 0.14);
      const rightY = deadzone(activePad.axes[3] ?? 0, 0.14);
      const rt = activePad.buttons[7]?.value ?? 0;
      const lt = activePad.buttons[6]?.value ?? 0;

      if (!freeCamActive) {
        if (Math.abs(stickX) > 0.01) steer = stickX;
        if (rt > 0.04) throttle = Math.max(throttle, rt);
        if (lt > 0.04) brake = Math.max(brake, lt);
        if (activePad.buttons[0]?.pressed || activePad.buttons[1]?.pressed) {
          handbrake = true;
        }
      } else {
        const stickY = deadzone(activePad.axes[1] ?? 0, 0.12);
        if (Math.abs(stickY) > 0.01) s.freeForward = -stickY;
        if (Math.abs(stickX) > 0.01) s.freeRight = stickX;
      }

      s.cameraOrbitX += rightX * 2.2 * dt;
      s.cameraOrbitY += rightY * 1.6 * dt;

      const pressed = (idx: number): boolean => {
        const cur = Boolean(activePad!.buttons[idx]?.pressed);
        const prev = Boolean(this.prevGamepadButtons[idx]);
        return cur && !prev;
      };

      if (pressed(3)) s.toggleCamera = true; // Y / Triangle
      if (pressed(2)) s.toggleHeadlights = true; // X / Square
      if (pressed(4)) s.toggleLeftIndicator = true; // LB
      if (pressed(5)) s.toggleRightIndicator = true; // RB
      if (pressed(9)) s.togglePause = true; // Start
      if (pressed(8)) s.resetVehicle = true; // Select / Back

      for (let i = 0; i < activePad.buttons.length; i++) {
        this.prevGamepadButtons[i] = Boolean(activePad.buttons[i]?.pressed);
      }
    } else {
      s.gamepadConnected = false;
      s.gamepadName = '';
    }

    s.throttle = throttle;
    s.brake = brake;
    s.steer = steer;
    s.handbrake = handbrake;
    return s;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
  }
}
