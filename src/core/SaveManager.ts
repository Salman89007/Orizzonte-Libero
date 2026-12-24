import { GameSettings, GraphicsPreset, WeatherType, eventBus } from './EventBus';

const STORAGE_KEY = 'orizzonte_libero_settings_v3';

export const DEFAULT_SETTINGS: GameSettings = {
  graphicsPreset: 'high',
  resolutionScale: 1.0,
  adaptiveQuality: true,
  showPerfStats: false,
  masterVolume: 0.8,
  engineVolume: 0.85,
  sfxVolume: 0.8,
  ambientVolume: 0.55,
  units: 'kmh',
  cameraDistance: 7.4,
  cameraHeight: 2.55,
  steeringSensitivity: 1.0,
  weather: 'golden',
  timeOfDay: 17.35, // Dramatic low golden-hour Dolomites sunlight (Strada Passo mood)
  selectedVehicle: 'lx600',
  selectedPaintIndex: {
    escalade: 0,
    lx600: 0,
  },
};

export class SaveManager {
  private settings: GameSettings;

  constructor() {
    this.settings = this.load();
  }

  private load(): GameSettings {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_SETTINGS);
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      return {
        ...structuredClone(DEFAULT_SETTINGS),
        ...parsed,
        selectedPaintIndex: {
          ...DEFAULT_SETTINGS.selectedPaintIndex,
          ...(parsed.selectedPaintIndex ?? {}),
        },
      };
    } catch {
      return structuredClone(DEFAULT_SETTINGS);
    }
  }

  get(): GameSettings {
    return this.settings;
  }

  update(patch: Partial<GameSettings>): GameSettings {
    this.settings = {
      ...this.settings,
      ...patch,
      selectedPaintIndex: patch.selectedPaintIndex
        ? { ...this.settings.selectedPaintIndex, ...patch.selectedPaintIndex }
        : this.settings.selectedPaintIndex,
    };
    this.save();
    eventBus.emit('settings:changed', this.settings);
    return this.settings;
  }

  setPreset(preset: GraphicsPreset): GameSettings {
    const scaleByPreset: Record<GraphicsPreset, number> = {
      low: 0.75,
      medium: 0.9,
      high: 1.0,
      ultra: 1.25,
    };
    return this.update({
      graphicsPreset: preset,
      resolutionScale: scaleByPreset[preset],
    });
  }

  setWeather(weather: WeatherType, timeOfDay?: number): GameSettings {
    const nextTime =
      timeOfDay ??
      (weather === 'night'
        ? 22.0
        : weather === 'golden'
          ? 18.2
          : weather === 'fog'
            ? 7.5
            : this.settings.timeOfDay);
    const updated = this.update({ weather, timeOfDay: nextTime });
    eventBus.emit('weather:changed', { weather: updated.weather, timeOfDay: updated.timeOfDay });
    return updated;
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage quota errors in private browsing
    }
  }
}
