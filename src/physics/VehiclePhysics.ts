import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { PhysicsManager, RaycastHitResult } from './PhysicsManager';
import { VehicleSpec } from '../vehicles/VehicleSpecs';

export type SurfaceType = 'asphalt' | 'gravel' | 'grass' | 'dirt';

export interface SurfaceQueryFn {
  (x: number, z: number): { height: number; surface: SurfaceType };
}

export interface WheelRuntimeState {
  name: 'FL' | 'FR' | 'RL' | 'RR';
  isFront: boolean;
  isLeft: boolean;
  grounded: boolean;
  compression: number;
  prevCompression: number;
  suspensionLength: number;
  steerAngle: number;
  spinAngle: number;
  angularVelocity: number;
  slipRatio: number;
  slipAngle: number;
  skidIntensity: number;
  normalLoad: number;
  surface: SurfaceType;
  worldContact: THREE.Vector3;
  localWheelCenter: THREE.Vector3;
}

export interface VehicleControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  handbrake: boolean;
  steeringSensitivity: number;
}

const SURFACE_GRIP: Record<SurfaceType, number> = {
  asphalt: 1.0,
  gravel: 0.76,
  dirt: 0.70,
  grass: 0.62,
};

const SURFACE_ROLLING: Record<SurfaceType, number> = {
  asphalt: 1.0,
  gravel: 1.7,
  dirt: 1.9,
  grass: 2.2,
};

/**
 * Rock-solid 4-wheel Rapier3D rigid-body raycast luxury SUV physics controller.
 * Uses per-substep resetForces/resetTorques + critically damped spring-damper suspension +
 * anti-roll stabilization + traction-circle tire forces so the SUV is planted, weighty,
 * responsive, and NEVER launches or flips spontaneously.
 */
export class VehiclePhysics {
  public readonly spec: VehicleSpec;
  public readonly body: RAPIER.RigidBody;
  public readonly collider: RAPIER.Collider;
  public readonly wheels: WheelRuntimeState[] = [];

  public speedMs = 0;
  public forwardSpeedMs = 0;
  public speedKmh = 0;
  public rpm: number;
  public gear = 1; // -1 = R, 1..10 = D1..D10
  public steerAngle = 0;
  public smoothedSteerInput = 0;
  public absActive = false;
  public groundedWheels = 0;
  public avgSkidIntensity = 0;
  public lastCollisionImpulse = 0;
  public currentSurface: SurfaceType = 'asphalt';
  public fuelLiters: number;
  public offroadLift = false; // H: raises AHC / Air Ride suspension +12cm for deep off-road rock crawling!
  public diffLock = false;    // G: locks 50/50 4WD low-range torque + boosts mud/gravel/grass grip!
  private currentLiftOffset = 0;

  public readonly position = new THREE.Vector3();
  public readonly quaternion = new THREE.Quaternion();
  public readonly linearVelocity = new THREE.Vector3();
  public readonly angularVelocity = new THREE.Vector3();

  private physics: PhysicsManager;
  private surfaceQuery: SurfaceQueryFn;
  private shiftCooldown = 0;
  private absPhase = 0;
  private prevSpeedMs = 0;

  // Pre-allocated scratch objects (zero GC)
  private readonly _rayHit: RaycastHitResult = {
    hit: false,
    toi: 0,
    pointX: 0,
    pointY: 0,
    pointZ: 0,
    normalX: 0,
    normalY: 1,
    normalZ: 0,
    colliderHandle: -1,
  };
  private readonly _downDir = new THREE.Vector3();
  private readonly _forwardDir = new THREE.Vector3();
  private readonly _rightDir = new THREE.Vector3();
  private readonly _upDir = new THREE.Vector3();
  private readonly _wheelWorldOrigin = new THREE.Vector3();
  private readonly _wheelForward = new THREE.Vector3();
  private readonly _wheelRight = new THREE.Vector3();
  private readonly _contactVel = new THREE.Vector3();
  private readonly _rVec = new THREE.Vector3();
  private readonly _angCrossR = new THREE.Vector3();
  private readonly _forceVec = new THREE.Vector3();
  private readonly _forcePoint = new THREE.Vector3();
  private readonly _steerQuat = new THREE.Quaternion();
  private readonly _prevLinVel = new THREE.Vector3();
  private readonly _velDelta = new THREE.Vector3();

  constructor(
    physics: PhysicsManager,
    spec: VehicleSpec,
    spawnPos: THREE.Vector3,
    spawnYawRad: number,
    surfaceQuery: SurfaceQueryFn
  ) {
    this.physics = physics;
    this.spec = spec;
    this.surfaceQuery = surfaceQuery;
    this.rpm = spec.powertrain.idleRpm;
    this.fuelLiters = spec.powertrain.fuelCapacityL;

    const created = physics.createDynamicVehicleBody(
      spawnPos,
      spawnYawRad,
      spec.chassisHalfExtents,
      spec.chassisColliderOffsetY,
      spec.massKg
    );
    this.body = created.body;
    this.collider = created.collider;

    // Initialize wheels near static equilibrium compression so frame 1 is completely calm
    const eqComp = spec.suspension.maxTravel * 0.45;
    const eqLen = spec.suspension.restLength - eqComp;

    for (const w of spec.wheels) {
      this.wheels.push({
        name: w.name,
        isFront: w.isFront,
        isLeft: w.isLeft,
        grounded: false,
        compression: eqComp,
        prevCompression: eqComp,
        suspensionLength: eqLen,
        steerAngle: 0,
        spinAngle: 0,
        angularVelocity: 0,
        slipRatio: 0,
        slipAngle: 0,
        skidIntensity: 0,
        normalLoad: (spec.massKg * 9.81) * 0.25,
        surface: 'asphalt',
        worldContact: new THREE.Vector3(),
        localWheelCenter: new THREE.Vector3(w.anchor[0], w.anchor[1] - eqLen, w.anchor[2]),
      });
    }

    this.syncTransformFromBody();
  }

  resetTo(pos: THREE.Vector3, yawRad: number): void {
    const halfYaw = yawRad * 0.5;
    this.body.resetForces(true);
    this.body.resetTorques(true);
    this.body.setTranslation({ x: pos.x, y: pos.y, z: pos.z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.gear = 1;
    this.rpm = this.spec.powertrain.idleRpm;
    this.steerAngle = 0;
    this.smoothedSteerInput = 0;
    this.lastCollisionImpulse = 0;
    this._prevLinVel.set(0, 0, 0);

    const eqComp = this.spec.suspension.maxTravel * 0.45;
    const eqLen = this.spec.suspension.restLength - eqComp;
    for (const w of this.wheels) {
      w.grounded = false;
      w.compression = eqComp;
      w.prevCompression = eqComp;
      w.suspensionLength = eqLen;
      w.angularVelocity = 0;
      w.skidIntensity = 0;
    }
    this.syncTransformFromBody();
  }

  refillFuel(): void {
    this.fuelLiters = this.spec.powertrain.fuelCapacityL;
  }

  syncTransformFromBody(): void {
    const t = this.body.translation();
    const r = this.body.rotation();
    const lv = this.body.linvel();
    const av = this.body.angvel();

    this.position.set(t.x, t.y, t.z);
    this.quaternion.set(r.x, r.y, r.z, r.w);
    this.linearVelocity.set(lv.x, lv.y, lv.z);
    this.angularVelocity.set(av.x, av.y, av.z);
  }

  step(dt: number, input: VehicleControlInput): void {
    // CRITICAL RAPIER3D RULE: Always clear persistent user forces/torques at the start of every substep!
    // Without this, Rapier permanently accumulates forces across frames and launches the vehicle into the air.
    this.body.resetForces(false);
    this.body.resetTorques(false);

    this.syncTransformFromBody();

    // Detect sharp collision velocity delta for audio
    this._velDelta.subVectors(this.linearVelocity, this._prevLinVel);
    const accelJump = this._velDelta.length();
    if (accelJump > 3.8 && this.prevSpeedMs > 2.5) {
      this.lastCollisionImpulse = Math.min(1.0, (accelJump - 3.5) / 14.0);
    } else {
      this.lastCollisionImpulse *= Math.max(0, 1 - dt * 10);
    }
    this._prevLinVel.copy(this.linearVelocity);

    // Local chassis basis (Three.js: forward = -Z, right = +X, up = +Y)
    this._forwardDir.set(0, 0, -1).applyQuaternion(this.quaternion).normalize();
    this._rightDir.set(1, 0, 0).applyQuaternion(this.quaternion).normalize();
    this._upDir.set(0, 1, 0).applyQuaternion(this.quaternion).normalize();
    this._downDir.copy(this._upDir).negate();

    this.forwardSpeedMs = this.linearVelocity.dot(this._forwardDir);
    this.speedMs = this.linearVelocity.length();
    this.speedKmh = this.speedMs * 3.6;
    this.prevSpeedMs = this.speedMs;

    // 1. Speed-dependent steering
    const speedRatio = Math.min(1, this.speedKmh / 150);
    const maxAngleNow =
      this.spec.steering.maxSteerAngleRad *
      (1 - speedRatio * (1 - this.spec.steering.highSpeedSteerFactor));

    const targetSteer = -THREE.MathUtils.clamp(input.steer, -1, 1);
    const rate =
      Math.abs(targetSteer) > Math.abs(this.smoothedSteerInput)
        ? this.spec.steering.steerSpeed * input.steeringSensitivity
        : this.spec.steering.returnSpeed;
    this.smoothedSteerInput = THREE.MathUtils.lerp(
      this.smoothedSteerInput,
      targetSteer,
      Math.min(1, rate * dt)
    );
    this.steerAngle = this.smoothedSteerInput * maxAngleNow;

    // 2. Automatic Drive / Reverse & 10-Speed Transmission
    const hasFuel = this.fuelLiters > 0.01;
    let effectiveThrottle = hasFuel ? input.throttle : 0;
    let effectiveBrake = input.brake;

    if (input.handbrake) {
      effectiveThrottle = 0;
      effectiveBrake = Math.max(effectiveBrake, 0.5);
    } else if (this.gear === -1) {
      if (input.throttle > 0.05) {
        if (this.forwardSpeedMs < -0.5) {
          effectiveThrottle = 0;
          effectiveBrake = input.throttle;
        } else {
          this.gear = 1;
        }
      } else if (input.brake > 0.05) {
        effectiveThrottle = hasFuel ? input.brake * 0.65 : 0;
        effectiveBrake = 0;
      }
    } else {
      if (input.brake > 0.15 && this.forwardSpeedMs < 0.55 && input.throttle < 0.05) {
        this.gear = -1;
        effectiveThrottle = hasFuel ? input.brake * 0.65 : 0;
        effectiveBrake = 0;
      }
    }

    this.shiftCooldown = Math.max(0, this.shiftCooldown - dt);
    const absForwardSpeed = Math.abs(this.forwardSpeedMs);
    const wheelRps = absForwardSpeed / (2 * Math.PI * this.spec.wheelRadius);
    const currentRatio =
      this.gear === -1
        ? this.spec.powertrain.reverseRatio
        : this.spec.powertrain.gearRatios[
            Math.max(0, Math.min(this.spec.powertrain.gearRatios.length - 1, this.gear - 1))
          ];

    const drivetrainRpm = wheelRps * 60 * currentRatio * this.spec.powertrain.finalDrive;
    const torqueConverterRpm =
      this.spec.powertrain.idleRpm +
      effectiveThrottle * 1550 +
      Math.max(0, drivetrainRpm - this.spec.powertrain.idleRpm);
    const targetRpm = THREE.MathUtils.clamp(
      Math.max(drivetrainRpm, torqueConverterRpm),
      this.spec.powertrain.idleRpm,
      this.spec.powertrain.redlineRpm
    );
    this.rpm = THREE.MathUtils.lerp(this.rpm, targetRpm, Math.min(1, dt * 10));

    if (this.gear >= 1 && this.shiftCooldown <= 0) {
      const maxGear = this.spec.powertrain.gearRatios.length;
      if (this.rpm > this.spec.powertrain.shiftUpRpm && this.gear < maxGear && effectiveThrottle > 0.1) {
        this.gear++;
        this.shiftCooldown = 0.34;
      } else if (this.rpm < this.spec.powertrain.shiftDownRpm && this.gear > 1) {
        this.gear--;
        this.shiftCooldown = 0.28;
      }
    }

    if (hasFuel) {
      const idleBurn = 0.0004 * dt;
      const loadBurn =
        (this.spec.powertrain.fuelConsumptionRate / 100000) *
        absForwardSpeed *
        dt *
        (0.55 + effectiveThrottle * 1.15);
      this.fuelLiters = Math.max(0, this.fuelLiters - idleBurn - loadBurn);
    }

    const rpmNorm =
      (this.rpm - this.spec.powertrain.idleRpm) /
      (this.spec.powertrain.redlineRpm - this.spec.powertrain.idleRpm);
    let torqueCurve = 0.80 + 0.28 * Math.sin(Math.min(1, Math.max(0, rpmNorm)) * Math.PI * 0.92);
    if (this.spec.audioProfile === 'v6_tt') {
      torqueCurve = 0.88 + 0.20 * Math.sin(Math.min(1, Math.max(0, rpmNorm + 0.1)) * Math.PI * 0.85);
    }

    const topSpeedMs = this.spec.powertrain.topSpeedKmh / 3.6;
    const speedLimiter =
      this.gear === -1
        ? THREE.MathUtils.clamp(1 - Math.max(0, absForwardSpeed - 11) / 4, 0, 1)
        : THREE.MathUtils.clamp(1 - Math.max(0, absForwardSpeed - (topSpeedMs - 6)) / 6, 0, 1);

    const driveSign = this.gear === -1 ? -1 : 1;
    const gearBoost = Math.min(1.85, 0.58 + currentRatio * 0.28);
    const totalDriveForce =
      driveSign *
      effectiveThrottle *
      this.spec.powertrain.maxEngineForce *
      torqueCurve *
      gearBoost *
      speedLimiter;

    this.absPhase += dt * 85;
    const wantsAbs = effectiveBrake > 0.78 && this.speedKmh > 18 && !input.handbrake;
    this.absActive = wantsAbs && this.groundedWheels >= 2;
    const absFactor = this.absActive ? 0.80 + 0.20 * Math.sin(this.absPhase) : 1.0;

    // Smoothly actuate AHC / Air Ride height lift (+0.12m in off-road mode!)
    const targetLift = this.offroadLift ? 0.12 : 0.0;
    this.currentLiftOffset = THREE.MathUtils.lerp(this.currentLiftOffset, targetLift, Math.min(1, dt * 3.5));
    const effectiveRestLength = this.spec.suspension.restLength + this.currentLiftOffset;

    // 3. Per-wheel raycasts & critically-damped suspension
    const susp = this.spec.suspension;
    const maxRayLength = effectiveRestLength + this.spec.wheelRadius + 0.12;
    const maxSuspForcePerWheel = this.spec.massKg * 9.81 * 0.85; // Hard physical cap prevents any impulse spike!
    let grounded = 0;
    let skidSum = 0;

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const mount = this.spec.wheels[i];
      const wasGrounded = w.grounded;
      w.prevCompression = w.compression;

      if (w.isFront) {
        const ackermannBoost =
          (w.isLeft && this.steerAngle > 0) || (!w.isLeft && this.steerAngle < 0) ? 1.06 : 0.94;
        w.steerAngle = this.steerAngle * ackermannBoost;
      } else {
        w.steerAngle = 0;
      }

      this._wheelWorldOrigin
        .set(mount.anchor[0], mount.anchor[1], mount.anchor[2])
        .applyQuaternion(this.quaternion)
        .add(this.position);

      const hit = this.physics.castRayInto(
        this._wheelWorldOrigin.x,
        this._wheelWorldOrigin.y,
        this._wheelWorldOrigin.z,
        this._downDir.x,
        this._downDir.y,
        this._downDir.z,
        maxRayLength,
        this._rayHit,
        this.body
      );

      const surfSample = this.surfaceQuery(this._wheelWorldOrigin.x, this._wheelWorldOrigin.z);
      w.surface = surfSample.surface;

      let effectiveHit = hit;
      let hitToi = this._rayHit.toi;
      let contactY = this._rayHit.pointY;

      // Smooth analytical road/terrain fallback if trimesh misses between seams
      if (!hit && this._upDir.y > 0.45) {
        const verticalDist = this._wheelWorldOrigin.y - surfSample.height;
        if (verticalDist > 0.02 && verticalDist <= maxRayLength) {
          effectiveHit = true;
          hitToi = verticalDist / Math.max(0.55, this._upDir.y);
          this._rayHit.pointX = this._wheelWorldOrigin.x;
          this._rayHit.pointY = surfSample.height;
          this._rayHit.pointZ = this._wheelWorldOrigin.z;
          contactY = surfSample.height;
        }
      }

      if (effectiveHit && hitToi <= effectiveRestLength + this.spec.wheelRadius) {
        w.grounded = true;
        grounded++;
        const rawSuspLen = hitToi - this.spec.wheelRadius;
        const clampedLen = THREE.MathUtils.clamp(
          rawSuspLen,
          effectiveRestLength - susp.maxTravel,
          effectiveRestLength
        );
        w.suspensionLength = clampedLen;
        w.compression = effectiveRestLength - clampedLen;
        w.worldContact.set(this._rayHit.pointX, contactY, this._rayHit.pointZ);

        // Zero velocity derivative on touchdown frame so landing never spikes!
        if (!wasGrounded) {
          w.prevCompression = w.compression;
        }

        const springK = w.isFront ? susp.stiffnessFront : susp.stiffnessRear;
        const compVel = THREE.MathUtils.clamp((w.compression - w.prevCompression) / dt, -3.5, 3.5);
        const damperC = compVel >= 0 ? susp.dampingCompression : susp.dampingRebound;
        const suspForce = springK * w.compression + damperC * compVel;

        w.normalLoad = THREE.MathUtils.clamp(suspForce, 0, maxSuspForcePerWheel);
      } else {
        w.grounded = false;
        w.compression = 0;
        w.prevCompression = 0;
        w.suspensionLength = THREE.MathUtils.lerp(
          w.suspensionLength,
          susp.restLength,
          Math.min(1, dt * 10)
        );
        w.normalLoad = 0;
        w.skidIntensity = 0;
        w.slipRatio = 0;
        w.slipAngle = 0;
      }

      w.localWheelCenter.set(mount.anchor[0], mount.anchor[1] - w.suspensionLength, mount.anchor[2]);
    }

    this.groundedWheels = grounded;
    if (grounded > 0) {
      this.currentSurface = this.wheels[0].grounded ? this.wheels[0].surface : this.wheels[2].surface;
    }

    // 4. Anti-roll bars (keeps tall luxury SUV flat and composed in sweeping mountain bends)
    const applyAntiRoll = (leftIdx: number, rightIdx: number, stiffness: number) => {
      const wl = this.wheels[leftIdx];
      const wr = this.wheels[rightIdx];
      if (!wl.grounded && !wr.grounded) return;
      const arbForce = THREE.MathUtils.clamp((wl.compression - wr.compression) * stiffness, -4500, 4500);
      if (wl.grounded) wl.normalLoad = THREE.MathUtils.clamp(wl.normalLoad + arbForce, 0, maxSuspForcePerWheel);
      if (wr.grounded) wr.normalLoad = THREE.MathUtils.clamp(wr.normalLoad - arbForce, 0, maxSuspForcePerWheel);
    };
    applyAntiRoll(0, 1, susp.antiRollFront);
    applyAntiRoll(2, 3, susp.antiRollRear);

    // 5. Apply suspension & tire forces cleanly (clamped & roll-center stabilized)
    const gripLongBase = this.spec.tires.peakGripLongitudinal;
    const gripLatBase = this.spec.tires.peakGripLateral;
    const cornerMass = this.spec.massKg * 0.25;

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const mount = this.spec.wheels[i];
      if (!w.grounded) {
        w.angularVelocity *= Math.max(0, 1 - dt * 1.5);
        w.spinAngle += w.angularVelocity * dt;
        continue;
      }

      // Contact velocity: v_lin + omega x r
      this._rVec.subVectors(w.worldContact, this.position);
      this._angCrossR.crossVectors(this.angularVelocity, this._rVec);
      this._contactVel.addVectors(this.linearVelocity, this._angCrossR);

      this._steerQuat.setFromAxisAngle(this._upDir, w.steerAngle);
      this._wheelForward.copy(this._forwardDir).applyQuaternion(this._steerQuat).normalize();
      this._wheelRight.copy(this._rightDir).applyQuaternion(this._steerQuat).normalize();

      const vLong = this._contactVel.dot(this._wheelForward);
      const vLat = this._contactVel.dot(this._wheelRight);

      const baseMu = SURFACE_GRIP[w.surface];
      const surfaceMu = this.diffLock && w.surface !== 'asphalt' ? Math.min(0.96, baseMu + 0.22) : baseMu;
      const rollMult = SURFACE_ROLLING[w.surface];

      // Longitudinal drive, braking & rolling resistance (50/50 locked 4WD with low-range torque boost when diffLock is active!)
      const axleSplit = this.diffLock
        ? 0.25
        : w.isFront
          ? this.spec.powertrain.frontTorqueSplit * 0.5
          : (1 - this.spec.powertrain.frontTorqueSplit) * 0.5;
      let fLong = totalDriveForce * axleSplit * (this.diffLock ? 1.28 : 1.0);

      if (effectiveThrottle < 0.03 && Math.abs(vLong) > 0.25) {
        fLong -= Math.sign(vLong) * 280;
      }
      fLong -= vLong * this.spec.tires.rollingResistance * w.normalLoad * rollMult * 0.12;

      // Service brakes with smooth low-speed stop stabilization (never overshoots zero!)
      if (effectiveBrake > 0.01) {
        const brakeBias = w.isFront ? 0.30 : 0.20;
        const maxBrakeHere = this.spec.powertrain.maxBrakeForce * brakeBias * effectiveBrake * absFactor;
        const stopForce = (Math.abs(vLong) * cornerMass) / dt;
        const appliedBrake = Math.min(maxBrakeHere, stopForce * 0.75);
        if (Math.abs(vLong) > 0.04) {
          fLong -= Math.sign(vLong) * appliedBrake;
        }
      }

      // Handbrake locks rear tires cleanly
      let latGripFactor = 1.0;
      if (input.handbrake && !w.isFront) {
        latGripFactor = 0.38;
        const stopForce = (Math.abs(vLong) * cornerMass) / dt;
        const appliedHb = Math.min(this.spec.powertrain.handbrakeForce * 0.5, stopForce * 0.8);
        if (Math.abs(vLong) > 0.04) {
          fLong -= Math.sign(vLong) * appliedHb;
        }
      }

      // Lateral cornering force (smooth saturation + mathematically stable low-speed damping!)
      const denomSpeed = Math.max(Math.abs(vLong), 2.2);
      const slipAngle = Math.atan2(vLat, denomSpeed);
      w.slipAngle = slipAngle;

      const maxLatForce = w.normalLoad * gripLatBase * surfaceMu * latGripFactor;
      const maxLongForce = w.normalLoad * gripLongBase * surfaceMu;

      // Cap lateral force so explicit step can never reverse vLat in a single frame!
      const maxStableLat = (Math.abs(vLat) * cornerMass) / dt * 0.55;
      let fLat =
        -Math.atan(slipAngle * this.spec.tires.corneringStiffness * 0.52) *
        (2 / Math.PI) *
        maxLatForce;
      if (Math.abs(vLong) < 1.5) {
        const damped = -vLat * cornerMass * 8.0;
        fLat = THREE.MathUtils.clamp(damped, -maxLatForce, maxLatForce);
      }
      if (Math.abs(fLat) > maxStableLat && Math.abs(vLat) > 0.001) {
        fLat = Math.sign(fLat) * Math.max(maxStableLat, maxLatForce * 0.12);
      }

      // Combined traction circle clamp
      const normLong = maxLongForce > 1 ? fLong / maxLongForce : 0;
      const normLat = maxLatForce > 1 ? fLat / maxLatForce : 0;
      const combined = Math.hypot(normLong, normLat);
      if (combined > 1.0) {
        fLong /= combined;
        fLat /= combined;
        w.skidIntensity = THREE.MathUtils.clamp((combined - 1.0) * 1.1, 0, 1);
      } else {
        const lateralSkid = Math.max(0, Math.abs(slipAngle) - 0.18) * 2.0 * Math.min(1, this.speedKmh / 28);
        w.skidIntensity = THREE.MathUtils.clamp(lateralSkid, 0, 1);
      }
      skidSum += w.skidIntensity;

      // Wheel visual spin
      w.angularVelocity = input.handbrake && !w.isFront ? 0 : vLong / this.spec.wheelRadius;
      w.spinAngle += w.angularVelocity * dt;

      // Apply vertical suspension force at the wheel anchor X/Z, and tire forces near chassis roll center!
      // Applying lateral force near CoM height creates realistic ~4-6 deg SUV body roll WITHOUT ever flipping!
      this._forceVec.copy(this._upDir).multiplyScalar(w.normalLoad);
      this._forcePoint
        .set(mount.anchor[0], mount.anchor[1] * 0.5, mount.anchor[2])
        .applyQuaternion(this.quaternion)
        .add(this.position);

      this.body.addForceAtPoint(
        { x: this._forceVec.x, y: this._forceVec.y, z: this._forceVec.z },
        { x: this._forcePoint.x, y: this._forcePoint.y, z: this._forcePoint.z },
        true
      );

      // Horizontal tire traction force applied near chassis CoM (natural 4-6 deg body roll, ZERO embankment flip!)
      this._forceVec
        .set(0, 0, 0)
        .addScaledVector(this._wheelForward, fLong)
        .addScaledVector(this._wheelRight, fLat);
      this._forcePoint
        .set(mount.anchor[0], this.spec.chassisColliderOffsetY - 0.12, mount.anchor[2])
        .applyQuaternion(this.quaternion)
        .add(this.position);

      this.body.addForceAtPoint(
        { x: this._forceVec.x, y: this._forceVec.y, z: this._forceVec.z },
        { x: this._forcePoint.x, y: this._forcePoint.y, z: this._forcePoint.z },
        true
      );
    }

    this.avgSkidIntensity = skidSum * 0.25;

    // 6. Aerodynamic drag
    const dragMag =
      0.5 *
      1.225 *
      this.spec.powertrain.dragCoefficient *
      this.spec.powertrain.frontalArea *
      this.speedMs *
      this.speedMs;
    if (this.speedMs > 0.2) {
      const invSpeed = 1 / this.speedMs;
      this.body.addForce(
        {
          x: -this.linearVelocity.x * invSpeed * dragMag,
          y: -this.linearVelocity.y * invSpeed * dragMag,
          z: -this.linearVelocity.z * invSpeed * dragMag,
        },
        true
      );
    }

    // 7. Active Roll Stability Control (RSC / KDSS) — mathematically verified signs via dR/dt = F x R = -U, dF/dt = R x F = +U!
    if (grounded >= 1 && this._upDir.y > 0.35) {
      const rollSin = this._rightDir.y;
      const pitchSin = this._forwardDir.y;
      const rollRate = this.angularVelocity.dot(this._forwardDir);
      const pitchRate = this.angularVelocity.dot(this._rightDir);
      // Correct signs: +rollSin restores R.y -> 0; -pitchSin restores F.y -> 0; -rate damps oscillation!
      const stabRoll = rollSin * this.spec.massKg * 18.0 - rollRate * this.spec.massKg * 5.2;
      const stabPitch = -pitchSin * this.spec.massKg * 7.5 - pitchRate * this.spec.massKg * 3.6;
      this._forceVec
        .set(0, 0, 0)
        .addScaledVector(this._forwardDir, stabRoll)
        .addScaledVector(this._rightDir, stabPitch);
      this.body.addTorque({ x: this._forceVec.x, y: this._forceVec.y, z: this._forceVec.z }, true);
    }
  }

  dispose(): void {
    this.physics.removeRigidBody(this.body);
  }
}
