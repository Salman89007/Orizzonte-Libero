import * as THREE from 'three';
import { SaveManager } from './SaveManager';
import { PerformanceManager } from './PerformanceManager';
import { AssetManager } from './AssetManager';
import { WeatherType, eventBus } from './EventBus';
import { RenderPipeline } from '../rendering/RenderPipeline';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { SkyAndWeather } from '../rendering/SkyAndWeather';
import { DustEffects } from '../rendering/DustEffects';
import { PhysicsManager } from '../physics/PhysicsManager';
import { WorldManager } from '../world/WorldManager';
import { VehicleController } from '../vehicles/VehicleController';
import { CameraManager, CameraTarget } from '../camera/CameraManager';
import { InputManager } from '../input/InputManager';
import { AudioManager } from '../audio/AudioManager';
import { UIManager } from '../ui/UIManager';

const WEATHER_CYCLE: WeatherType[] = ['clear', 'golden', 'overcast', 'fog', 'rain', 'night'];

/**
 * Top-level game engine coordinating fixed-timestep Rapier3D physics, Three.js WebGL2 rendering,
 * chunked open-world streaming, luxury SUV controller, cameras, procedural Web Audio & UI.
 */
export class GameEngine {
  private canvas: HTMLCanvasElement;
  private uiRoot: HTMLElement;

  private save!: SaveManager;
  private perf!: PerformanceManager;
  private pipeline!: RenderPipeline;
  private assets!: AssetManager;
  private materials!: MaterialLibrary;
  private sky!: SkyAndWeather;
  private dust!: DustEffects;
  private physics!: PhysicsManager;
  private world!: WorldManager;
  private vehicle!: VehicleController;
  private cameraMgr!: CameraManager;
  private input!: InputManager;
  private audio!: AudioManager;
  private ui!: UIManager;

  private rafId = 0;
  private lastTimeMs = 0;
  private elapsedSec = 0;
  private refuelCooldown = 0;
  private running = false;

  // Reusable CameraTarget object to avoid per-frame allocations
  private cameraTarget!: CameraTarget;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.canvas = canvas;
    this.uiRoot = uiRoot;
  }

  async init(): Promise<void> {
    this.save = new SaveManager();
    const settings = this.save.get();

    this.perf = new PerformanceManager();
    const profile = this.perf.applySettings(
      settings.graphicsPreset,
      settings.resolutionScale,
      settings.adaptiveQuality
    );

    this.pipeline = new RenderPipeline(this.canvas, profile);
    this.assets = new AssetManager(this.pipeline.renderer);
    this.materials = new MaterialLibrary(profile.anisotropy);
    this.sky = new SkyAndWeather(this.pipeline.scene, this.pipeline.renderer);
    this.sky.setShadowQuality(profile.shadowMapSize, profile.shadowsEnabled, profile.shadowDistance);
    this.sky.applyWeather(settings.weather, settings.timeOfDay);

    this.physics = new PhysicsManager();
    await this.physics.init();

    this.world = new WorldManager(this.pipeline.scene, this.materials, this.physics, this.assets);
    this.world.chunks.setStreamingConfig(profile.chunkRadius, profile.vegetationScale);
    this.world.setNightMode(this.sky.isDark());
    this.dust = new DustEffects(this.pipeline.scene);

    this.audio = new AudioManager();
    this.audio.applySettings(settings);

    const spawn = this.world.getSpawnPoint();
    const paintIdx = settings.selectedPaintIndex[settings.selectedVehicle] ?? 0;
    this.vehicle = new VehicleController(
      this.pipeline.scene,
      this.physics,
      this.assets,
      this.audio,
      this.world.terrain.getDriveableSurface,
      settings.selectedVehicle,
      paintIdx,
      spawn.position,
      spawn.yaw
    );

    this.cameraMgr = new CameraManager(this.pipeline.camera);
    this.cameraMgr.chaseDistance = settings.cameraDistance;
    this.cameraMgr.chaseHeight = settings.cameraHeight;
    this.cameraMgr.showroomMode = true; // Gentle scenic orbit behind Main Menu!

    this.cameraTarget = {
      position: this.vehicle.physics.position,
      quaternion: this.vehicle.physics.quaternion,
      linearVelocity: this.vehicle.physics.linearVelocity,
      forwardSpeedMs: 0,
      spec: this.vehicle.spec,
      physicsBody: this.vehicle.physics.body,
    };
    this.cameraMgr.snapToTarget(this.cameraTarget);

    this.input = new InputManager(this.canvas);

    this.ui = new UIManager(this.uiRoot, settings, this.world.roads, this.world.terrain, {
      onStartDrive: () => {
        this.audio.unlock();
        this.audio.setPaused(false);
        this.cameraMgr.showroomMode = false;
        this.ui.setMode('playing');
      },
      onOpenShowroom: () => {
        this.audio.unlock();
        this.audio.setPaused(true);
        this.cameraMgr.showroomMode = true;
        this.ui.setMode('showroom');
      },
      onSelectVehicle: (id, pIdx) => {
        this.save.update({ selectedVehicle: id });
        void this.vehicle.switchVehicle(id, pIdx, true).then(() => {
          this.refreshCameraTarget();
        });
      },
      onSelectPaint: (pIdx) => {
        const cur = this.save.get();
        this.save.update({
          selectedPaintIndex: {
            ...cur.selectedPaintIndex,
            [cur.selectedVehicle]: pIdx,
          },
        });
        this.vehicle.setPaint(pIdx);
      },
      onResume: () => {
        this.audio.unlock();
        this.audio.setPaused(false);
        this.cameraMgr.showroomMode = false;
        this.ui.setMode('playing');
      },
      onReturnToMenu: () => {
        this.audio.setPaused(true);
        this.cameraMgr.showroomMode = true;
        this.ui.setMode('menu');
      },
      onResetVehicle: () => {
        const pt = this.world.getNearestRoadResetPoint(
          this.vehicle.physics.position.x,
          this.vehicle.physics.position.z
        );
        this.vehicle.physics.resetTo(pt.position, pt.yaw);
      },
      onCycleCamera: () => this.input.triggerAction('toggleCamera'),
      onToggleHeadlights: () => this.input.triggerAction('toggleHeadlights'),
      onToggleDoors: () => this.input.triggerAction('toggleDoors'),
      onToggleMirrors: () => this.input.triggerAction('toggleMirrors'),
      onToggleLift: () => this.input.triggerAction('toggleLift'),
      onToggleDiffLock: () => this.input.triggerAction('toggleDiffLock'),
      onRestartTrail: () => this.world.trail.restart(),
      onSettingsChanged: (patch) => {
        const updated = this.save.update(patch);
        this.applySettings(updated);
      },
      onPresetSelected: (preset) => {
        const updated = this.save.setPreset(preset);
        this.applySettings(updated);
        eventBus.emit('toast', { message: `Graphics Preset: ${preset.toUpperCase()}`, durationMs: 1800 });
      },
      onWeatherSelected: (weather, timeOfDay) => {
        const updated = this.save.setWeather(weather, timeOfDay);
        this.sky.applyWeather(updated.weather, updated.timeOfDay);
        this.world.setNightMode(this.sky.isDark());
        this.ui.syncSettingsUI(updated);
      },
      onTeleportLandmark: (landmarkId) => {
        const lm = this.world.roads.landmarks.find((l) => l.id === landmarkId);
        if (!lm) return;
        const pos = new THREE.Vector3(lm.x, lm.y + 0.65, lm.z);
        this.world.chunks.preloadAround(pos.x, pos.z);
        this.vehicle.physics.resetTo(pos, lm.yaw);
        this.cameraMgr.snapToTarget(this.cameraTarget);
        eventBus.emit('toast', { message: `Arrived at ${lm.name}`, durationMs: 2200 });
      },
    });

    window.addEventListener('resize', this.onResize);
    window.addEventListener('pointerdown', this.onFirstInteraction, { once: true });
    window.addEventListener('keydown', this.onFirstInteraction, { once: true });

    // Expose debug handle for QA/profiling inspection
    (window as unknown as { __ORIZZONTE__?: GameEngine }).__ORIZZONTE__ = this;

    this.running = true;
    this.lastTimeMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private onFirstInteraction = (): void => {
    this.audio.unlock();
  };

  private onResize = (): void => {
    this.pipeline.resize(window.innerWidth, window.innerHeight, this.perf.getEffectivePixelRatio());
  };

  private refreshCameraTarget(): void {
    this.cameraTarget.position = this.vehicle.physics.position;
    this.cameraTarget.quaternion = this.vehicle.physics.quaternion;
    this.cameraTarget.linearVelocity = this.vehicle.physics.linearVelocity;
    this.cameraTarget.spec = this.vehicle.spec;
    this.cameraTarget.physicsBody = this.vehicle.physics.body;
  }

  private applySettings(s: ReturnType<SaveManager['get']>): void {
    const profile = this.perf.applySettings(s.graphicsPreset, s.resolutionScale, s.adaptiveQuality);
    const dpr = this.perf.getEffectivePixelRatio();
    this.pipeline.applyQuality(profile, dpr);
    this.sky.setShadowQuality(profile.shadowMapSize, profile.shadowsEnabled, profile.shadowDistance);
    this.materials.setAnisotropy(profile.anisotropy);
    this.world.chunks.setStreamingConfig(profile.chunkRadius, profile.vegetationScale);
    this.audio.applySettings(s);
    this.cameraMgr.chaseDistance = s.cameraDistance;
    this.cameraMgr.chaseHeight = s.cameraHeight;
    this.ui.syncSettingsUI(s);
  }

  private loop = (nowMs: number): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDtMs = nowMs - this.lastTimeMs;
    this.lastTimeMs = nowMs;
    const dt = Math.min(0.05, Math.max(0.001, rawDtMs / 1000));
    this.elapsedSec += dt;

    const settings = this.save.get();
    const uiMode = this.ui.getMode();
    const isPlaying = uiMode === 'playing';
    const input = this.input.poll(dt, isPlaying && this.cameraMgr.mode === 'free');

    // Global shortcut handlers
    if (input.togglePause) {
      if (uiMode === 'playing') {
        this.audio.setPaused(true);
        this.ui.setMode('paused');
      } else if (uiMode === 'paused') {
        this.audio.setPaused(false);
        this.ui.setMode('playing');
      }
    }

    if (input.togglePerf) {
      const updated = this.save.update({ showPerfStats: !settings.showPerfStats });
      this.ui.syncSettingsUI(updated);
    }

    if (input.cycleWeather && isPlaying) {
      const idx = (WEATHER_CYCLE.indexOf(settings.weather) + 1) % WEATHER_CYCLE.length;
      const nextW = WEATHER_CYCLE[idx];
      const updated = this.save.setWeather(nextW);
      this.sky.applyWeather(updated.weather, updated.timeOfDay);
      this.world.setNightMode(this.sky.isDark());
      this.ui.syncSettingsUI(updated);
      eventBus.emit('toast', { message: `Weather: ${nextW.toUpperCase()}`, durationMs: 1800 });
    }

    if (isPlaying) {
      if (input.toggleCamera) {
        const nextCam = this.cameraMgr.cycleMode(this.cameraTarget);
        eventBus.emit('toast', { message: `Camera: ${nextCam.toUpperCase()}`, durationMs: 1400 });
      }
      const resetPt = this.world.getNearestRoadResetPoint(
        this.vehicle.physics.position.x,
        this.vehicle.physics.position.z
      );
      this.vehicle.handleActions(input, resetPt);
    }

    // 1. Fixed-timestep Rapier3D physics update
    const physStart = performance.now();
    if (uiMode !== 'paused') {
      const holdStationary = !isPlaying;
      this.physics.step(dt, (fixedDt) => {
        this.vehicle.stepPhysics(fixedDt, input, settings.steeringSensitivity, holdStationary);
      });
    }
    const physMs = performance.now() - physStart;

    // 2. Sync 3D SUV visuals, suspension, steering wheel, lights & procedural audio
    this.vehicle.updateVisualsAndTelemetry(
      dt,
      input,
      isPlaying && this.cameraMgr.mode === 'cockpit'
    );

    // 3. Check Fuel Station proximity for interactive refueling
    this.refuelCooldown = Math.max(0, this.refuelCooldown - dt);
    if (isPlaying && this.refuelCooldown <= 0 && this.vehicle.telemetry.fuel < 96 && this.vehicle.physics.speedKmh < 12) {
      const fs = this.world.checkFuelStationZone(this.vehicle.physics.position);
      if (fs) {
        this.vehicle.physics.refillFuel();
        this.refuelCooldown = 6.0;
        eventBus.emit('toast', { message: `Tank Refilled at ${fs.name}`, durationMs: 2600 });
      }
    }

    // 4. Stream open-world chunks, off-road dust FX & summit trail checkpoint gates
    this.world.update(this.vehicle.physics.position);
    this.world.trail.update(dt, this.vehicle.physics.position, isPlaying);
    this.dust.update(
      dt,
      this.vehicle.physics.wheels,
      this.vehicle.physics.linearVelocity,
      this.vehicle.physics.speedKmh,
      this.vehicle.physics.position.y
    );
    this.perf.activeChunks = this.world.chunks.getActiveChunkCount();

    // 5. Update Camera
    this.cameraTarget.forwardSpeedMs = this.vehicle.physics.forwardSpeedMs;
    this.cameraMgr.update(
      dt,
      this.cameraTarget,
      input,
      this.physics,
      (x, z) => this.world.terrain.getHeight(x, z)
    );

    // 6. Update Sky, Sun shadow frustum, Weather & custom GLSL Fresnel Lake water
    this.sky.update(dt, this.vehicle.physics.position);
    this.materials.updateWater(
      this.elapsedSec,
      this.sky.sunDirection,
      this.sky.sunLight.color,
      this.sky.fog.color,
      this.sky.fog.density
    );
    // Wet-road specular reflections during rain (just like Strada Passo!)
    this.materials.road.asphalt.roughness = settings.weather === 'rain' ? 0.34 : 0.72;
    this.materials.road.asphalt.envMapIntensity = settings.weather === 'rain' ? 1.45 : 0.78;
    // Animate gentle Alpine breeze through instanced grass tufts
    this.world.props.updateWind(this.elapsedSec);

    // Optional Ultra live environment probe reflection
    const liveProbe = this.pipeline.updateReflectionProbe(
      this.vehicle.physics.position,
      this.vehicle.model.root
    );
    if (liveProbe) {
      this.vehicle.model.applyEnvMap(liveProbe);
    }

    // 7. Render frame
    const renderStart = performance.now();
    this.pipeline.render();
    const renderMs = performance.now() - renderStart;

    // 8. Record performance & update HUD
    this.perf.recordFrame(rawDtMs, physMs, renderMs, this.pipeline.renderer, (newDpr) => {
      this.pipeline.setPixelRatio(newDpr);
    });
    this.ui.update(dt, this.vehicle.telemetry, this.perf.snapshot, this.world.trail.status);
  };

  dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResize);
    this.input?.dispose();
    this.audio?.dispose();
    this.vehicle?.dispose();
    this.dust?.dispose();
    this.world?.dispose();
    this.sky?.dispose();
    this.materials?.dispose();
    this.assets?.dispose();
    this.pipeline?.dispose();
  }
}
