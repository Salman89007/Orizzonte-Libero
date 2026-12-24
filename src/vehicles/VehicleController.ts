import * as THREE from 'three';
import { VehicleId, VehicleTelemetry, eventBus } from '../core/EventBus';
import { VEHICLE_SPECS, VehicleSpec } from './VehicleSpecs';
import { PhysicsManager } from '../physics/PhysicsManager';
import { VehiclePhysics, SurfaceQueryFn } from '../physics/VehiclePhysics';
import { VehicleModel, VehicleLightState } from './VehicleModel';
import { AssetManager } from '../core/AssetManager';
import { InputState } from '../input/InputManager';
import { AudioManager } from '../audio/AudioManager';

/**
 * Coordinates the active luxury SUV: Rapier VehiclePhysics + Colab Blender VehicleModel +
 * interactive lights, indicators, doors, mirrors, fuel refilling & telemetry.
 */
export class VehicleController {
  public spec: VehicleSpec;
  public physics: VehiclePhysics;
  public model: VehicleModel;
  public readonly telemetry: VehicleTelemetry;

  private scene: THREE.Scene;
  private physicsManager: PhysicsManager;
  private assetManager: AssetManager;
  private surfaceQuery: SurfaceQueryFn;
  private audio: AudioManager;

  // Interactive toggles
  public headlights = 0; // 0 off, 1 low, 2 high
  public leftIndicator = false;
  public rightIndicator = false;
  public hazards = false;
  public doorsOpen = false;
  public mirrorsFolded = false;

  private indicatorTimer = 0;
  private indicatorBlinkOn = false;

  private readonly _forward = new THREE.Vector3();
  private readonly _lightState: VehicleLightState = {
    headlights: 0,
    braking: false,
    reversing: false,
    leftIndicatorOn: false,
    rightIndicatorOn: false,
    doorsOpen: false,
    mirrorsFolded: false,
  };

  constructor(
    scene: THREE.Scene,
    physicsManager: PhysicsManager,
    assetManager: AssetManager,
    audio: AudioManager,
    surfaceQuery: SurfaceQueryFn,
    initialVehicleId: VehicleId,
    initialPaintIndex: number,
    spawnPos: THREE.Vector3,
    spawnYaw: number
  ) {
    this.scene = scene;
    this.physicsManager = physicsManager;
    this.assetManager = assetManager;
    this.audio = audio;
    this.surfaceQuery = surfaceQuery;

    this.spec = VEHICLE_SPECS[initialVehicleId];
    this.physics = new VehiclePhysics(physicsManager, this.spec, spawnPos, spawnYaw, surfaceQuery);
    this.model = new VehicleModel(this.spec, initialPaintIndex);
    this.scene.add(this.model.root);
    this.audio.setProfile(this.spec.audioProfile);

    this.telemetry = {
      speedKmh: 0,
      rpm: this.spec.powertrain.idleRpm,
      maxRpm: this.spec.powertrain.redlineRpm,
      gear: 1,
      gearLabel: 'D1',
      throttle: 0,
      brake: 0,
      steering: 0,
      fuel: 100,
      headlights: 0,
      leftIndicator: false,
      rightIndicator: false,
      hazardLights: false,
      handbrake: false,
      absActive: false,
      doorsOpen: false,
      mirrorsFolded: false,
      offroadLift: false,
      diffLock: false,
      groundedWheels: 4,
      positionX: spawnPos.x,
      positionY: spawnPos.y,
      positionZ: spawnPos.z,
      headingRad: spawnYaw,
      surfaceType: 'asphalt',
    };

    void this.model.load(assetManager);
  }

  async switchVehicle(
    vehicleId: VehicleId,
    paintIndex: number,
    keepTransform = true,
    fallbackSpawn?: { position: THREE.Vector3; yaw: number }
  ): Promise<void> {
    const pos = keepTransform
      ? this.physics.position.clone().add(new THREE.Vector3(0, 0.25, 0))
      : (fallbackSpawn?.position.clone() ?? new THREE.Vector3(0, 7.6, 40));

    let yaw = fallbackSpawn?.yaw ?? 0;
    if (keepTransform) {
      this._forward.set(0, 0, -1).applyQuaternion(this.physics.quaternion);
      yaw = Math.atan2(-this._forward.x, -this._forward.z);
    }

    // Dispose old vehicle cleanly
    this.scene.remove(this.model.root);
    this.model.dispose();
    this.physics.dispose();

    // Create new vehicle with distinct mass, dimensions, suspension & powertrain
    this.spec = VEHICLE_SPECS[vehicleId];
    this.physics = new VehiclePhysics(this.physicsManager, this.spec, pos, yaw, this.surfaceQuery);
    this.model = new VehicleModel(this.spec, paintIndex);
    this.scene.add(this.model.root);
    this.audio.setProfile(this.spec.audioProfile);
    this.doorsOpen = false;
    this.mirrorsFolded = false;

    await this.model.load(this.assetManager);
    eventBus.emit('vehicle:changed', { vehicleId, paintIndex });
  }

  setPaint(paintIndex: number): void {
    const swatch = this.spec.paints[paintIndex % this.spec.paints.length];
    this.model.applyPaint(swatch);
  }

  handleActions(input: InputState, resetPos: { position: THREE.Vector3; yaw: number }): void {
    if (input.toggleHeadlights) {
      this.headlights = (this.headlights + 1) % 3;
      const labels = ['Headlights: OFF', 'Headlights: LOW BEAM', 'Headlights: HIGH BEAM'];
      eventBus.emit('toast', { message: labels[this.headlights], durationMs: 1800 });
    }
    if (input.toggleLeftIndicator) {
      this.hazards = false;
      this.leftIndicator = !this.leftIndicator;
      if (this.leftIndicator) this.rightIndicator = false;
      this.indicatorTimer = 0;
      this.indicatorBlinkOn = true;
    }
    if (input.toggleRightIndicator) {
      this.hazards = false;
      this.rightIndicator = !this.rightIndicator;
      if (this.rightIndicator) this.leftIndicator = false;
      this.indicatorTimer = 0;
      this.indicatorBlinkOn = true;
    }
    if (input.toggleHazards) {
      this.hazards = !this.hazards;
      this.leftIndicator = false;
      this.rightIndicator = false;
      this.indicatorTimer = 0;
      this.indicatorBlinkOn = this.hazards;
      eventBus.emit('toast', { message: this.hazards ? 'Hazard Lights: ON' : 'Hazard Lights: OFF', durationMs: 1500 });
    }
    if (input.toggleDoors) {
      if (this.physics.speedKmh < 12) {
        this.doorsOpen = !this.doorsOpen;
        this.audio.playDoorLatch(this.doorsOpen);
        eventBus.emit('toast', { message: this.doorsOpen ? 'Front Doors Opened' : 'Front Doors Closed', durationMs: 1500 });
      } else {
        eventBus.emit('toast', { message: 'Slow down to open doors', durationMs: 1500 });
      }
    }
    if (input.toggleMirrors) {
      this.mirrorsFolded = !this.mirrorsFolded;
      eventBus.emit('toast', { message: this.mirrorsFolded ? 'Mirrors Folded' : 'Mirrors Unfolded', durationMs: 1500 });
    }
    if (input.toggleLift) {
      this.physics.offroadLift = !this.physics.offroadLift;
      eventBus.emit('toast', {
        message: this.physics.offroadLift ? 'Suspension: OFF-ROAD HIGH (+12cm)' : 'Suspension: NORMAL HEIGHT',
        durationMs: 2000,
      });
    }
    if (input.toggleDiffLock) {
      this.physics.diffLock = !this.physics.diffLock;
      eventBus.emit('toast', {
        message: this.physics.diffLock ? '4WD Low-Range & Center Diff: LOCKED' : '4WD Mode: Full-Time AWD',
        durationMs: 2000,
      });
    }
    if (input.resetVehicle) {
      this.physics.resetTo(resetPos.position, resetPos.yaw);
      eventBus.emit('toast', { message: 'Vehicle Reset to Road', durationMs: 1500 });
    }
  }

  stepPhysics(dt: number, input: InputState, steeringSensitivity: number, pausedOrShowroom: boolean): void {
    // Auto-close doors safely when accelerating away
    if (this.doorsOpen && this.physics.speedKmh > 16) {
      this.doorsOpen = false;
      this.audio.playDoorLatch(false);
    }

    this.physics.step(dt, {
      throttle: pausedOrShowroom ? 0 : input.throttle,
      brake: pausedOrShowroom ? 0.6 : input.brake,
      steer: pausedOrShowroom ? 0 : input.steer,
      handbrake: pausedOrShowroom ? true : input.handbrake,
      steeringSensitivity,
    });
  }

  updateVisualsAndTelemetry(dt: number, input: InputState, isCockpit: boolean): void {
    this.physics.syncTransformFromBody();

    // Blink turn indicators at authentic 1.35 Hz with subtle relay audio tick
    const anyInd = this.leftIndicator || this.rightIndicator || this.hazards;
    if (anyInd) {
      this.indicatorTimer += dt;
      if (this.indicatorTimer >= 0.37) {
        this.indicatorTimer = 0;
        this.indicatorBlinkOn = !this.indicatorBlinkOn;
        this.audio.playIndicatorClick(this.indicatorBlinkOn);
      }
    } else {
      this.indicatorBlinkOn = false;
      this.indicatorTimer = 0;
    }

    const gearLabel = this.physics.gear === -1 ? 'R' : this.physics.gear === 0 ? 'N' : `D${this.physics.gear}`;
    const fuelPct = (this.physics.fuelLiters / this.spec.powertrain.fuelCapacityL) * 100;
    const isBraking =
      (this.physics.gear >= 1 && input.brake > 0.08 && this.physics.forwardSpeedMs > 0.3) ||
      (this.physics.gear === -1 && input.throttle > 0.08) ||
      input.handbrake;

    this._lightState.headlights = this.headlights;
    this._lightState.braking = isBraking;
    this._lightState.reversing = this.physics.gear === -1;
    this._lightState.leftIndicatorOn = this.indicatorBlinkOn && (this.leftIndicator || this.hazards);
    this._lightState.rightIndicatorOn = this.indicatorBlinkOn && (this.rightIndicator || this.hazards);
    this._lightState.doorsOpen = this.doorsOpen;
    this._lightState.mirrorsFolded = this.mirrorsFolded;

    this.model.update(
      dt,
      this.physics.position,
      this.physics.quaternion,
      this.physics.wheels,
      this.physics.steerAngle,
      this._lightState,
      this.physics.speedKmh,
      this.physics.rpm,
      gearLabel,
      fuelPct
    );

    // Update vehicle engine, tire, wind & collision audio
    this.audio.update(
      dt,
      this.physics.rpm,
      this.spec.powertrain.redlineRpm,
      input.throttle,
      this.physics.speedKmh,
      this.physics.avgSkidIntensity,
      this.physics.currentSurface,
      isCockpit,
      this.physics.lastCollisionImpulse
    );

    // Update telemetry struct (zero allocation!)
    this._forward.set(0, 0, -1).applyQuaternion(this.physics.quaternion);
    const heading = Math.atan2(this._forward.x, -this._forward.z);

    const t = this.telemetry;
    t.speedKmh = this.physics.speedKmh;
    t.rpm = this.physics.rpm;
    t.maxRpm = this.spec.powertrain.redlineRpm;
    t.gear = this.physics.gear;
    t.gearLabel = gearLabel;
    t.throttle = input.throttle;
    t.brake = input.brake;
    t.steering = this.physics.smoothedSteerInput;
    t.fuel = fuelPct;
    t.headlights = this.headlights;
    t.leftIndicator = this._lightState.leftIndicatorOn;
    t.rightIndicator = this._lightState.rightIndicatorOn;
    t.hazardLights = this.hazards;
    t.handbrake = input.handbrake;
    t.absActive = this.physics.absActive;
    t.doorsOpen = this.doorsOpen;
    t.mirrorsFolded = this.mirrorsFolded;
    t.offroadLift = this.physics.offroadLift;
    t.diffLock = this.physics.diffLock;
    t.groundedWheels = this.physics.groundedWheels;
    t.positionX = this.physics.position.x;
    t.positionY = this.physics.position.y;
    t.positionZ = this.physics.position.z;
    t.headingRad = heading;
    t.surfaceType = this.physics.currentSurface;
  }

  dispose(): void {
    this.scene.remove(this.model.root);
    this.model.dispose();
    this.physics.dispose();
  }
}
