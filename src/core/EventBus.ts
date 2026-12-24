export type VehicleId = 'escalade' | 'lx600';
export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';
export type CameraMode = 'chase' | 'cockpit' | 'hood' | 'free';
export type WeatherType = 'clear' | 'golden' | 'overcast' | 'fog' | 'rain' | 'night';

export interface GameSettings {
  graphicsPreset: GraphicsPreset;
  resolutionScale: number; // 0.5 to 1.5
  adaptiveQuality: boolean;
  showPerfStats: boolean;
  masterVolume: number;
  engineVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  units: 'kmh' | 'mph';
  cameraDistance: number;
  cameraHeight: number;
  steeringSensitivity: number;
  weather: WeatherType;
  timeOfDay: number; // 0..24 hours
  selectedVehicle: VehicleId;
  selectedPaintIndex: Record<VehicleId, number>;
}

export interface VehicleTelemetry {
  speedKmh: number;
  rpm: number;
  maxRpm: number;
  gear: number; // -1 = R, 0 = N, 1..10 = D1..D10
  gearLabel: string;
  throttle: number;
  brake: number;
  steering: number;
  fuel: number; // 0..100
  headlights: number; // 0 = off, 1 = low, 2 = high
  leftIndicator: boolean;
  rightIndicator: boolean;
  hazardLights: boolean;
  handbrake: boolean;
  absActive: boolean;
  doorsOpen: boolean;
  mirrorsFolded: boolean;
  offroadLift: boolean;
  diffLock: boolean;
  groundedWheels: number;
  positionX: number;
  positionY: number;
  positionZ: number;
  headingRad: number;
  surfaceType: 'asphalt' | 'gravel' | 'grass' | 'dirt';
}

export interface GameEvents {
  'settings:changed': GameSettings;
  'vehicle:changed': { vehicleId: VehicleId; paintIndex: number };
  'camera:changed': { mode: CameraMode };
  'game:state': { state: 'menu' | 'showroom' | 'playing' | 'paused' };
  'weather:changed': { weather: WeatherType; timeOfDay: number };
  'toast': { message: string; durationMs?: number };
  'fuel:refilled': { amount: number };
}

type Listener<T> = (payload: T) => void;

export class EventBus {
  private listeners = new Map<keyof GameEvents, Set<Listener<unknown>>>();

  on<K extends keyof GameEvents>(event: K, listener: Listener<GameEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<unknown>);
    return () => {
      set?.delete(listener as Listener<unknown>);
    };
  }

  emit<K extends keyof GameEvents>(event: K, payload: GameEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of set) {
      (listener as Listener<GameEvents[K]>)(payload);
    }
  }
}

export const eventBus = new EventBus();
