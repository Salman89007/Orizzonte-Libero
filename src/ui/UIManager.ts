import {
  CameraMode,
  GameSettings,
  GraphicsPreset,
  VehicleId,
  VehicleTelemetry,
  WeatherType,
  eventBus,
} from '../core/EventBus';
import { PerfSnapshot } from '../core/PerformanceManager';
import { VEHICLE_SPECS } from '../vehicles/VehicleSpecs';
import { MinimapRenderer } from './MinimapRenderer';
import { RoadNetwork, TrailCheckpoint } from '../world/RoadNetwork';
import { TerrainSystem } from '../world/TerrainSystem';
import { TrailStatus } from '../world/TrailChallenge';

export interface UICallbacks {
  onStartDrive: () => void;
  onOpenShowroom: () => void;
  onSelectVehicle: (id: VehicleId, paintIndex: number) => void;
  onSelectPaint: (paintIndex: number) => void;
  onResume: () => void;
  onReturnToMenu: () => void;
  onResetVehicle: () => void;
  onCycleCamera: () => void;
  onToggleHeadlights: () => void;
  onToggleDoors: () => void;
  onToggleMirrors: () => void;
  onToggleLift: () => void;
  onToggleDiffLock: () => void;
  onRestartTrail: () => void;
  onSettingsChanged: (patch: Partial<GameSettings>) => void;
  onPresetSelected: (preset: GraphicsPreset) => void;
  onWeatherSelected: (weather: WeatherType, timeOfDay?: number) => void;
  onTeleportLandmark: (landmarkId: string) => void;
}

export class UIManager {
  private root: HTMLElement;
  private cb: UICallbacks;
  private settings: GameSettings;
  private minimap: MinimapRenderer;

  // Cached DOM references for zero-churn 60fps HUD updates
  private mainMenuEl!: HTMLElement;
  private showroomEl!: HTMLElement;
  private hudEl!: HTMLElement;
  private pauseEl!: HTMLElement;
  private settingsModalEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private perfEl!: HTMLElement;

  // Live HUD elements
  private speedValEl!: HTMLElement;
  private speedUnitEl!: HTMLElement;
  private gearValEl!: HTMLElement;
  private rpmBarEl!: HTMLElement;
  private rpmNumEl!: HTMLElement;
  private fuelBarEl!: HTMLElement;
  private fuelPctEl!: HTMLElement;
  private camBadgeEl!: HTMLElement;
  private headlightBadgeEl!: HTMLElement;
  private indLeftEl!: HTMLElement;
  private indRightEl!: HTMLElement;
  private absBadgeEl!: HTMLElement;
  private handbrakeBadgeEl!: HTMLElement;
  private liftBadgeEl!: HTMLElement;
  private diffBadgeEl!: HTMLElement;
  private liftBtnEl!: HTMLElement;
  private diffBtnEl!: HTMLElement;
  private trailCardEl!: HTMLElement;
  private trailTitleEl!: HTMLElement;
  private trailMetaEl!: HTMLElement;
  private vehicleTagEl!: HTMLElement;
  private surfaceTagEl!: HTMLElement;
  private activeCheckpoints: TrailCheckpoint[] = [];

  private toastTimer = 0;
  private uiMode: 'menu' | 'showroom' | 'playing' | 'paused' = 'menu';

  constructor(
    root: HTMLElement,
    settings: GameSettings,
    roads: RoadNetwork,
    terrain: TerrainSystem,
    callbacks: UICallbacks
  ) {
    this.root = root;
    this.settings = settings;
    this.cb = callbacks;

    this.renderShell(roads);
    this.activeCheckpoints = roads.trailCheckpoints;
    const minimapCanvas = this.root.querySelector('#hud-minimap') as HTMLCanvasElement;
    this.minimap = new MinimapRenderer(minimapCanvas, roads, terrain);

    this.bindEvents();
    this.syncSettingsUI(settings);
    this.setMode('menu');

    eventBus.on('toast', ({ message, durationMs }) => {
      this.showToast(message, durationMs ?? 2200);
    });
    eventBus.on('camera:changed', ({ mode }) => {
      const names: Record<CameraMode, string> = {
        chase: 'CHASE CAM',
        cockpit: 'COCKPIT VIEW',
        hood: 'HOOD CAM',
        free: 'FREE CAM',
      };
      this.camBadgeEl.textContent = names[mode];
    });
  }

  private renderShell(roads: RoadNetwork): void {
    const landmarkButtons = roads.landmarks
      .filter((l) => l.kind !== 'camp')
      .map(
        (l) => `<button class="chip-btn" data-teleport="${l.id}">${l.name}</button>`
      )
      .join('');

    this.root.innerHTML = `
      <!-- MAIN MENU OVERLAY -->
      <div id="screen-menu" class="overlay-screen">
        <div class="menu-panel">
          <div class="brand-kicker">ALPINE OFF-ROAD SUV SIMULATOR</div>
          <h1 class="brand-title">ORIZZONTE <span>LIBERO</span></h1>
          <p class="brand-sub">Conquer 16 km² of rugged Alpine mountains, pine forest mud trails, rocky ridges, lakeside viaducts, and rock tunnels in the Lexus LX 600 and Cadillac Escalade.</p>
          <div class="menu-actions">
            <button id="btn-play" class="btn-primary">HIT THE TRAIL</button>
            <button id="btn-showroom" class="btn-secondary">GARAGE & VEHICLE SELECT</button>
            <button id="btn-menu-settings" class="btn-ghost">SETTINGS & GRAPHICS</button>
          </div>
          <div class="controls-strip">
            <span><b>WASD</b> Drive</span>
            <span><b>H</b> Air/AHC Lift</span>
            <span><b>G</b> 4WD Diff Lock</span>
            <span><b>SPACE</b> Handbrake</span>
            <span><b>C</b> Camera</span>
            <span><b>L</b> Lights</span>
            <span><b>R</b> Reset</span>
            <span><b>ESC</b> Pause</span>
          </div>
        </div>
      </div>

      <!-- VEHICLE SELECTION SHOWROOM -->
      <div id="screen-showroom" class="overlay-screen hidden">
        <div class="showroom-topbar">
          <div>
            <div class="brand-kicker">LUXURY SUV SHOWROOM</div>
            <h2 id="showroom-title" class="showroom-heading">Cadillac Escalade</h2>
            <div id="showroom-subtitle" class="showroom-sub">2025 Sport Platinum — 6.2L V8</div>
          </div>
          <button id="btn-showroom-back" class="btn-ghost">← BACK</button>
        </div>

        <div class="showroom-bottom">
          <div class="vehicle-cards">
            <button class="veh-card" data-vehicle="escalade">
              <div class="veh-brand">CADILLAC</div>
              <div class="veh-name">Escalade Sport Platinum</div>
              <div class="veh-meta">6.2L V8 · 420 HP · 2,720 kg · Air Ride</div>
            </button>
            <button class="veh-card" data-vehicle="lx600">
              <div class="veh-brand">LEXUS</div>
              <div class="veh-name">LX 600 Ultra Luxury</div>
              <div class="veh-meta">3.5L TT-V6 · 409 HP · 2,580 kg · Hydraulic AHC</div>
            </button>
          </div>

          <div class="showroom-specs-panel">
            <div id="showroom-specs" class="specs-grid"></div>
            <div class="paint-row">
              <span class="paint-label">EXTERIOR FINISH</span>
              <div id="paint-swatches" class="swatches"></div>
            </div>
            <div class="showroom-cta">
              <span class="drag-hint">Drag anywhere to inspect 360°</span>
              <button id="btn-showroom-drive" class="btn-primary">SPAWN & DRIVE</button>
            </div>
          </div>
        </div>
      </div>

      <!-- IN-GAME HUD -->
      <div id="screen-hud" class="hud-layer hidden">
        <!-- Top-left Minimap & Vehicle tag -->
        <div class="hud-top-left">
          <div class="minimap-frame">
            <canvas id="hud-minimap" width="176" height="176"></canvas>
          </div>
          <div class="hud-meta-pill">
            <span id="hud-vehicle-tag">LEXUS LX 600</span>
            <span class="dot">·</span>
            <span id="hud-surface-tag">ASPHALT</span>
          </div>
          <div id="hud-trail-card" class="hud-trail-card">
            <div id="hud-trail-title" class="trail-title">SUMMIT TRAIL · 1/6</div>
            <div id="hud-trail-meta" class="trail-meta">Forest Trail Gate · 120m</div>
          </div>
        </div>

        <!-- Top-right quick controls -->
        <div class="hud-top-right">
          <button id="hud-btn-lift" class="hud-pill-btn" title="AHC / Air Ride Lift (H)">LIFT: STD</button>
          <button id="hud-btn-diff" class="hud-pill-btn" title="4WD Low-Range & Center Diff Lock (G)">4WD: AWD</button>
          <button id="hud-btn-cam" class="hud-pill-btn" title="Change Camera (C)"><span id="hud-cam-badge">CHASE CAM</span></button>
          <button id="hud-btn-lights" class="hud-pill-btn" title="Headlights (L)"><span id="hud-light-badge">LIGHTS: OFF</span></button>
          <button id="hud-btn-doors" class="hud-pill-btn" title="Toggle Doors (F)">DOORS</button>
          <button id="hud-btn-showroom" class="hud-pill-btn" title="Switch SUV">SUV</button>
          <button id="hud-btn-fs" class="hud-pill-btn" title="Fullscreen">⛶</button>
          <button id="hud-btn-pause" class="hud-pill-btn" title="Pause (Esc)">MENU</button>
        </div>

        <!-- Bottom-right Luxury Digital Cluster -->
        <div class="hud-cluster">
          <div class="cluster-signals">
            <span id="hud-ind-l" class="signal-arrow">◀</span>
            <span id="hud-lift" class="status-tag">LIFT</span>
            <span id="hud-diff" class="status-tag">4WDL</span>
            <span id="hud-abs" class="status-tag">ABS</span>
            <span id="hud-hb" class="status-tag">PARK</span>
            <span id="hud-ind-r" class="signal-arrow">▶</span>
          </div>
          <div class="cluster-main">
            <div class="speed-block">
              <span id="hud-speed">0</span>
              <span id="hud-unit">KM/H</span>
            </div>
            <div class="gear-badge" id="hud-gear">D1</div>
          </div>
          <div class="rpm-row">
            <div class="rpm-track"><div id="hud-rpm-bar" class="rpm-fill"></div></div>
            <span id="hud-rpm-num">680 RPM</span>
          </div>
          <div class="fuel-row">
            <span class="fuel-label">FUEL</span>
            <div class="fuel-track"><div id="hud-fuel-bar" class="fuel-fill"></div></div>
            <span id="hud-fuel-pct">100%</span>
          </div>
        </div>
      </div>

      <!-- PAUSE MENU -->
      <div id="screen-pause" class="overlay-screen modal-backdrop hidden">
        <div class="modal-card">
          <div class="brand-kicker">PAUSED</div>
          <h2 class="modal-title">ORIZZONTE LIBERO</h2>
          <div class="pause-actions">
            <button id="btn-resume" class="btn-primary">RESUME DRIVING</button>
            <button id="btn-pause-showroom" class="btn-secondary">SWITCH VEHICLE / PAINT</button>
            <button id="btn-pause-settings" class="btn-secondary">GRAPHICS & AUDIO SETTINGS</button>
            <button id="btn-pause-reset" class="btn-ghost">RESET VEHICLE ON TRAIL</button>
            <button id="btn-pause-trail" class="btn-ghost">RESTART SUMMIT HILLCLIMB</button>
            <button id="btn-pause-menu" class="btn-ghost">MAIN MENU</button>
          </div>
          <div class="teleport-section">
            <div class="section-label">FAST TRAVEL LANDMARKS</div>
            <div class="chip-grid">${landmarkButtons}</div>
          </div>
        </div>
      </div>

      <!-- SETTINGS MODAL -->
      <div id="screen-settings" class="overlay-screen modal-backdrop hidden">
        <div class="modal-card settings-card">
          <div class="modal-header">
            <div>
              <div class="brand-kicker">SYSTEM CONFIGURATION</div>
              <h2 class="modal-title">SETTINGS</h2>
            </div>
            <button id="btn-settings-close" class="btn-ghost">DONE</button>
          </div>

          <div class="settings-grid">
            <div class="settings-section">
              <div class="section-label">GRAPHICS PRESET</div>
              <div class="preset-row">
                <button class="chip-btn" data-preset="low">Low</button>
                <button class="chip-btn" data-preset="medium">Medium</button>
                <button class="chip-btn" data-preset="high">High</button>
                <button class="chip-btn" data-preset="ultra">Ultra</button>
              </div>

              <label class="slider-row">
                <span>Render Scale <b id="val-res">100%</b></span>
                <input id="inp-res" type="range" min="50" max="150" step="5" value="100" />
              </label>

              <label class="toggle-row">
                <span>Adaptive Resolution (Target 60 FPS)</span>
                <input id="inp-adaptive" type="checkbox" checked />
              </label>

              <label class="toggle-row">
                <span>Show Performance Profiler (P)</span>
                <input id="inp-perf" type="checkbox" />
              </label>

              <div class="section-label" style="margin-top:12px;">ENVIRONMENT & WEATHER</div>
              <div class="preset-row wrap">
                <button class="chip-btn" data-weather="clear">Clear Day</button>
                <button class="chip-btn" data-weather="golden">Golden Hour</button>
                <button class="chip-btn" data-weather="overcast">Overcast</button>
                <button class="chip-btn" data-weather="fog">Alpine Fog</button>
                <button class="chip-btn" data-weather="rain">Rain</button>
                <button class="chip-btn" data-weather="night">Night</button>
              </div>
              <label class="slider-row">
                <span>Time of Day <b id="val-time">15:12</b></span>
                <input id="inp-time" type="range" min="0" max="24" step="0.25" value="15.2" />
              </label>
            </div>

            <div class="settings-section">
              <div class="section-label">AUDIO MIXER</div>
              <label class="slider-row">
                <span>Master Volume <b id="val-vol-master">80%</b></span>
                <input id="inp-vol-master" type="range" min="0" max="100" value="80" />
              </label>
              <label class="slider-row">
                <span>Engine & Exhaust <b id="val-vol-engine">85%</b></span>
                <input id="inp-vol-engine" type="range" min="0" max="100" value="85" />
              </label>
              <label class="slider-row">
                <span>Tires & Effects <b id="val-vol-sfx">80%</b></span>
                <input id="inp-vol-sfx" type="range" min="0" max="100" value="80" />
              </label>
              <label class="slider-row">
                <span>Environment Ambience <b id="val-vol-ambient">55%</b></span>
                <input id="inp-vol-ambient" type="range" min="0" max="100" value="55" />
              </label>

              <div class="section-label" style="margin-top:12px;">CAMERA & CONTROLS</div>
              <label class="slider-row">
                <span>Chase Distance <b id="val-cam-dist">7.4m</b></span>
                <input id="inp-cam-dist" type="range" min="4.8" max="12.0" step="0.2" value="7.4" />
              </label>
              <label class="slider-row">
                <span>Chase Height <b id="val-cam-height">2.65m</b></span>
                <input id="inp-cam-height" type="range" min="1.6" max="4.5" step="0.1" value="2.65" />
              </label>
              <div class="preset-row">
                <button class="chip-btn" data-units="kmh">KM/H</button>
                <button class="chip-btn" data-units="mph">MPH</button>
                <button id="btn-settings-fs" class="chip-btn">Toggle Fullscreen</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- PERFORMANCE PROFILER HUD -->
      <div id="perf-overlay" class="perf-overlay hidden"></div>

      <!-- TOAST NOTIFICATIONS -->
      <div id="toast-banner" class="toast-banner hidden"></div>
    `;

    // Bind element refs
    this.mainMenuEl = this.root.querySelector('#screen-menu')!;
    this.showroomEl = this.root.querySelector('#screen-showroom')!;
    this.hudEl = this.root.querySelector('#screen-hud')!;
    this.pauseEl = this.root.querySelector('#screen-pause')!;
    this.settingsModalEl = this.root.querySelector('#screen-settings')!;
    this.toastEl = this.root.querySelector('#toast-banner')!;
    this.perfEl = this.root.querySelector('#perf-overlay')!;

    this.speedValEl = this.root.querySelector('#hud-speed')!;
    this.speedUnitEl = this.root.querySelector('#hud-unit')!;
    this.gearValEl = this.root.querySelector('#hud-gear')!;
    this.rpmBarEl = this.root.querySelector('#hud-rpm-bar')!;
    this.rpmNumEl = this.root.querySelector('#hud-rpm-num')!;
    this.fuelBarEl = this.root.querySelector('#hud-fuel-bar')!;
    this.fuelPctEl = this.root.querySelector('#hud-fuel-pct')!;
    this.camBadgeEl = this.root.querySelector('#hud-cam-badge')!;
    this.headlightBadgeEl = this.root.querySelector('#hud-light-badge')!;
    this.indLeftEl = this.root.querySelector('#hud-ind-l')!;
    this.indRightEl = this.root.querySelector('#hud-ind-r')!;
    this.absBadgeEl = this.root.querySelector('#hud-abs')!;
    this.handbrakeBadgeEl = this.root.querySelector('#hud-hb')!;
    this.liftBadgeEl = this.root.querySelector('#hud-lift')!;
    this.diffBadgeEl = this.root.querySelector('#hud-diff')!;
    this.liftBtnEl = this.root.querySelector('#hud-btn-lift')!;
    this.diffBtnEl = this.root.querySelector('#hud-btn-diff')!;
    this.trailCardEl = this.root.querySelector('#hud-trail-card')!;
    this.trailTitleEl = this.root.querySelector('#hud-trail-title')!;
    this.trailMetaEl = this.root.querySelector('#hud-trail-meta')!;
    this.vehicleTagEl = this.root.querySelector('#hud-vehicle-tag')!;
    this.surfaceTagEl = this.root.querySelector('#hud-surface-tag')!;
  }

  private bindEvents(): void {
    const q = (sel: string) => this.root.querySelector(sel)!;

    q('#btn-play').addEventListener('click', () => this.cb.onStartDrive());
    q('#btn-showroom').addEventListener('click', () => this.cb.onOpenShowroom());
    q('#btn-menu-settings').addEventListener('click', () => this.openSettings());

    q('#btn-showroom-back').addEventListener('click', () => this.cb.onReturnToMenu());
    q('#btn-showroom-drive').addEventListener('click', () => this.cb.onStartDrive());

    this.root.querySelectorAll('[data-vehicle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-vehicle') as VehicleId;
        const paintIdx = this.settings.selectedPaintIndex[id] ?? 0;
        this.cb.onSelectVehicle(id, paintIdx);
        this.renderShowroomInfo(id, paintIdx);
      });
    });

    // HUD buttons
    q('#hud-btn-lift').addEventListener('click', () => this.cb.onToggleLift());
    q('#hud-btn-diff').addEventListener('click', () => this.cb.onToggleDiffLock());
    q('#hud-btn-cam').addEventListener('click', () => this.cb.onCycleCamera());
    q('#hud-btn-lights').addEventListener('click', () => this.cb.onToggleHeadlights());
    q('#hud-btn-doors').addEventListener('click', () => this.cb.onToggleDoors());
    q('#hud-btn-showroom').addEventListener('click', () => this.cb.onOpenShowroom());
    q('#hud-btn-fs').addEventListener('click', () => this.toggleFullscreen());
    q('#hud-btn-pause').addEventListener('click', () => this.setMode('paused'));

    // Pause menu buttons
    q('#btn-resume').addEventListener('click', () => this.cb.onResume());
    q('#btn-pause-showroom').addEventListener('click', () => this.cb.onOpenShowroom());
    q('#btn-pause-settings').addEventListener('click', () => this.openSettings());
    q('#btn-pause-reset').addEventListener('click', () => {
      this.cb.onResetVehicle();
      this.cb.onResume();
    });
    q('#btn-pause-trail').addEventListener('click', () => {
      this.cb.onRestartTrail();
      this.cb.onResume();
    });
    q('#btn-pause-menu').addEventListener('click', () => this.cb.onReturnToMenu());

    this.root.querySelectorAll('[data-teleport]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-teleport')!;
        this.cb.onTeleportLandmark(id);
        this.cb.onResume();
      });
    });

    // Settings controls
    q('#btn-settings-close').addEventListener('click', () => {
      this.settingsModalEl.classList.add('hidden');
    });
    q('#btn-settings-fs').addEventListener('click', () => this.toggleFullscreen());

    this.root.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = btn.getAttribute('data-preset') as GraphicsPreset;
        this.cb.onPresetSelected(p);
      });
    });

    this.root.querySelectorAll('[data-weather]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = btn.getAttribute('data-weather') as WeatherType;
        this.cb.onWeatherSelected(w);
      });
    });

    this.root.querySelectorAll('[data-units]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = btn.getAttribute('data-units') as 'kmh' | 'mph';
        this.cb.onSettingsChanged({ units: u });
      });
    });

    const bindRange = (id: string, cb: (v: number) => void) => {
      const inp = q(id) as HTMLInputElement;
      inp.addEventListener('input', () => cb(parseFloat(inp.value)));
    };

    bindRange('#inp-res', (v) => this.cb.onSettingsChanged({ resolutionScale: v / 100 }));
    bindRange('#inp-time', (v) => this.cb.onWeatherSelected(this.settings.weather, v));
    bindRange('#inp-vol-master', (v) => this.cb.onSettingsChanged({ masterVolume: v / 100 }));
    bindRange('#inp-vol-engine', (v) => this.cb.onSettingsChanged({ engineVolume: v / 100 }));
    bindRange('#inp-vol-sfx', (v) => this.cb.onSettingsChanged({ sfxVolume: v / 100 }));
    bindRange('#inp-vol-ambient', (v) => this.cb.onSettingsChanged({ ambientVolume: v / 100 }));
    bindRange('#inp-cam-dist', (v) => this.cb.onSettingsChanged({ cameraDistance: v }));
    bindRange('#inp-cam-height', (v) => this.cb.onSettingsChanged({ cameraHeight: v }));

    (q('#inp-adaptive') as HTMLInputElement).addEventListener('change', (e) => {
      this.cb.onSettingsChanged({ adaptiveQuality: (e.target as HTMLInputElement).checked });
    });
    (q('#inp-perf') as HTMLInputElement).addEventListener('change', (e) => {
      this.cb.onSettingsChanged({ showPerfStats: (e.target as HTMLInputElement).checked });
    });
  }

  private toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  }

  openSettings(): void {
    this.syncSettingsUI(this.settings);
    this.settingsModalEl.classList.remove('hidden');
  }

  setMode(mode: 'menu' | 'showroom' | 'playing' | 'paused'): void {
    this.uiMode = mode;
    this.mainMenuEl.classList.toggle('hidden', mode !== 'menu');
    this.showroomEl.classList.toggle('hidden', mode !== 'showroom');
    this.hudEl.classList.toggle('hidden', mode !== 'playing');
    this.pauseEl.classList.toggle('hidden', mode !== 'paused');
    if (mode === 'playing') {
      this.settingsModalEl.classList.add('hidden');
    }
    if (mode === 'showroom') {
      const id = this.settings.selectedVehicle;
      this.renderShowroomInfo(id, this.settings.selectedPaintIndex[id] ?? 0);
    }
    eventBus.emit('game:state', { state: mode });
  }

  getMode(): 'menu' | 'showroom' | 'playing' | 'paused' {
    return this.uiMode;
  }

  renderShowroomInfo(id: VehicleId, paintIdx: number): void {
    const spec = VEHICLE_SPECS[id];
    this.root.querySelector('#showroom-title')!.textContent = spec.displayName;
    this.root.querySelector('#showroom-subtitle')!.textContent = spec.subtitle;

    this.root.querySelectorAll('[data-vehicle]').forEach((el) => {
      el.classList.toggle('active', el.getAttribute('data-vehicle') === id);
    });

    const specsEl = this.root.querySelector('#showroom-specs')!;
    specsEl.innerHTML = `
      <div class="spec-item"><span>ENGINE</span><b>${spec.engineLabel}</b></div>
      <div class="spec-item"><span>OUTPUT</span><b>${spec.powerHp} HP · ${spec.torqueNm} Nm</b></div>
      <div class="spec-item"><span>CURB WEIGHT</span><b>${spec.massKg.toLocaleString()} kg</b></div>
      <div class="spec-item"><span>DIMENSIONS</span><b>${spec.dimensions.length.toFixed(2)}m × ${spec.dimensions.width.toFixed(2)}m</b></div>
      <div class="spec-item"><span>WHEELBASE</span><b>${spec.dimensions.wheelbase.toFixed(2)} m</b></div>
      <div class="spec-item"><span>DRIVETRAIN</span><b>${spec.drivetrainLabel}</b></div>
    `;

    const swatchesEl = this.root.querySelector('#paint-swatches')!;
    swatchesEl.innerHTML = spec.paints
      .map(
        (p, idx) => `
          <button class="swatch-btn ${idx === paintIdx ? 'active' : ''}" data-paint="${idx}" title="${p.name}"
            style="background:#${p.hex.toString(16).padStart(6, '0')}"></button>
        `
      )
      .join('');

    swatchesEl.querySelectorAll('[data-paint]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = parseInt(b.getAttribute('data-paint')!, 10);
        this.cb.onSelectPaint(idx);
        swatchesEl.querySelectorAll('.swatch-btn').forEach((s) => s.classList.remove('active'));
        b.classList.add('active');
      });
    });

    this.vehicleTagEl.textContent = spec.displayName.toUpperCase();
  }

  syncSettingsUI(s: GameSettings): void {
    this.settings = s;
    const setVal = (sel: string, val: string) => {
      const el = this.root.querySelector(sel) as HTMLInputElement | null;
      if (el) el.value = val;
    };
    const setText = (sel: string, txt: string) => {
      const el = this.root.querySelector(sel);
      if (el) el.textContent = txt;
    };

    setVal('#inp-res', String(Math.round(s.resolutionScale * 100)));
    setText('#val-res', `${Math.round(s.resolutionScale * 100)}%`);

    setVal('#inp-time', String(s.timeOfDay));
    const hrs = Math.floor(s.timeOfDay);
    const mins = Math.floor((s.timeOfDay - hrs) * 60);
    setText('#val-time', `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`);

    setVal('#inp-vol-master', String(Math.round(s.masterVolume * 100)));
    setText('#val-vol-master', `${Math.round(s.masterVolume * 100)}%`);
    setVal('#inp-vol-engine', String(Math.round(s.engineVolume * 100)));
    setText('#val-vol-engine', `${Math.round(s.engineVolume * 100)}%`);
    setVal('#inp-vol-sfx', String(Math.round(s.sfxVolume * 100)));
    setText('#val-vol-sfx', `${Math.round(s.sfxVolume * 100)}%`);
    setVal('#inp-vol-ambient', String(Math.round(s.ambientVolume * 100)));
    setText('#val-vol-ambient', `${Math.round(s.ambientVolume * 100)}%`);

    setVal('#inp-cam-dist', String(s.cameraDistance));
    setText('#val-cam-dist', `${s.cameraDistance.toFixed(1)}m`);
    setVal('#inp-cam-height', String(s.cameraHeight));
    setText('#val-cam-height', `${s.cameraHeight.toFixed(2)}m`);

    (this.root.querySelector('#inp-adaptive') as HTMLInputElement).checked = s.adaptiveQuality;
    (this.root.querySelector('#inp-perf') as HTMLInputElement).checked = s.showPerfStats;
    this.perfEl.classList.toggle('hidden', !s.showPerfStats);

    this.root.querySelectorAll('[data-preset]').forEach((el) => {
      el.classList.toggle('active', el.getAttribute('data-preset') === s.graphicsPreset);
    });
    this.root.querySelectorAll('[data-weather]').forEach((el) => {
      el.classList.toggle('active', el.getAttribute('data-weather') === s.weather);
    });
    this.root.querySelectorAll('[data-units]').forEach((el) => {
      el.classList.toggle('active', el.getAttribute('data-units') === s.units);
    });

    this.vehicleTagEl.textContent = VEHICLE_SPECS[s.selectedVehicle].displayName.toUpperCase();
  }

  showToast(message: string, durationMs = 2200): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('hidden');
    this.toastTimer = durationMs / 1000;
  }

  update(dt: number, telemetry: VehicleTelemetry, perf: PerfSnapshot, trail?: TrailStatus): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastEl.classList.add('hidden');
      }
    }

    if (this.settings.showPerfStats) {
      this.perfEl.textContent =
        `FPS ${Math.round(perf.fps)} (${perf.frameTimeMs.toFixed(1)}ms) | ` +
        `PHYS ${perf.physicsMs.toFixed(1)}ms | RENDER ${perf.renderMs.toFixed(1)}ms | ` +
        `DC ${perf.drawCalls} | TRIS ${(perf.triangles / 1000).toFixed(0)}k | ` +
        `CHUNKS ${perf.activeChunks} | SCALE ${(perf.dynamicScale * 100).toFixed(0)}%`;
    }

    if (this.uiMode !== 'playing') return;

    const speed =
      this.settings.units === 'mph' ? telemetry.speedKmh * 0.621371 : telemetry.speedKmh;
    this.speedValEl.textContent = String(Math.round(speed));
    this.speedUnitEl.textContent = this.settings.units === 'mph' ? 'MPH' : 'KM/H';
    this.gearValEl.textContent = telemetry.gearLabel;

    const rpmPct = Math.min(100, (telemetry.rpm / telemetry.maxRpm) * 100);
    this.rpmBarEl.style.width = `${rpmPct.toFixed(1)}%`;
    this.rpmBarEl.classList.toggle('redline', rpmPct > 84);
    this.rpmNumEl.textContent = `${Math.round(telemetry.rpm)} RPM`;

    const fuelPct = Math.max(0, Math.min(100, telemetry.fuel));
    this.fuelBarEl.style.width = `${fuelPct.toFixed(1)}%`;
    this.fuelBarEl.classList.toggle('low', fuelPct < 18);
    this.fuelPctEl.textContent = `${Math.round(fuelPct)}%`;

    const hlText = telemetry.headlights === 2 ? 'LIGHTS: HIGH' : telemetry.headlights === 1 ? 'LIGHTS: LOW' : 'LIGHTS: OFF';
    this.headlightBadgeEl.textContent = hlText;

    this.indLeftEl.classList.toggle('lit', telemetry.leftIndicator);
    this.indRightEl.classList.toggle('lit', telemetry.rightIndicator);
    this.liftBadgeEl.classList.toggle('lit', telemetry.offroadLift);
    this.diffBadgeEl.classList.toggle('lit', telemetry.diffLock);
    this.liftBtnEl.textContent = telemetry.offroadLift ? 'LIFT: HIGH' : 'LIFT: STD';
    this.liftBtnEl.classList.toggle('active', telemetry.offroadLift);
    this.diffBtnEl.textContent = telemetry.diffLock ? '4WD: LOCKED' : '4WD: AWD';
    this.diffBtnEl.classList.toggle('active', telemetry.diffLock);
    this.absBadgeEl.classList.toggle('lit', telemetry.absActive);
    this.handbrakeBadgeEl.classList.toggle('lit', telemetry.handbrake);
    this.surfaceTagEl.textContent = telemetry.surfaceType.toUpperCase();

    let nextCp: TrailCheckpoint | null = null;
    if (trail) {
      if (trail.finished) {
        const bestStr = trail.bestTimeSec
          ? `${Math.floor(trail.bestTimeSec / 60)}:${(trail.bestTimeSec % 60).toFixed(1).padStart(4, '0')}`
          : '--';
        this.trailTitleEl.textContent = 'SUMMIT CONQUERED';
        this.trailMetaEl.textContent = `Best: ${bestStr} · Pause to Restart`;
      } else {
        const fmt = (sec: number) =>
          `${Math.floor(sec / 60)}:${(sec % 60).toFixed(1).padStart(4, '0')}`;
        const timerText = trail.active ? ` · ${fmt(trail.elapsedSec)}` : '';
        this.trailTitleEl.textContent = `SUMMIT TRAIL · ${trail.currentIndex + 1}/${trail.total}${timerText}`;
        this.trailMetaEl.textContent = `${trail.nextName} · ${Math.round(trail.nextDistM)}m`;
        nextCp = this.activeCheckpoints[trail.currentIndex] ?? null;
      }
      this.trailCardEl.classList.remove('hidden');
    }

    this.minimap.render(telemetry.positionX, telemetry.positionZ, telemetry.headingRad, nextCp);
  }
}
