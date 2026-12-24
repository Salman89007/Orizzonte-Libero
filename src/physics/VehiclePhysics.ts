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
  compression: number; // 0 (extended) .. maxTravel (compressed)
  prevCompression: number;
  suspensionLength: number;
  steerAngle: number;
  spinAngle: number;
  angularVelocity: number;
  slipRatio: number;
  slipAngle: number;
  skidIntensity: number; // 0..1 for tire sound & effects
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
  gravel: 0.74,
  dirt: 0.68,
  grass: 0.58,
};

const SURFACE_ROLLING: Record<SurfaceType, number> = {
  asphalt: 1.0,
  gravel: 1.85,
  dirt: 2.1,
  grass: 2.5,
};

export class VehiclePhysics {
  public readonly spec: VehicleSpec;
  public readonly body: RAPIER.RigidBody;
  public readonly collider: RAPIER.Collider;
  public readonly wheels: WheelRuntimeState[] = [];

  // Runtime state exposed to HUD, Audio & Model
  public speedMs = 0;
  public forwardSpeedMs = 0;
  public speedKmh = 0;
  public rpm: number;
  public gear = 1; // -1 = R, 0 = N, 1..10 = Drive gears
  public steerAngle = 0;
  public smoothedSteerInput = 0;
  public absActive = false;
  public groundedWheels = 0;
  public avgSkidIntensity = 0;
  public lastCollisionImpulse = 0;
  public currentSurface: SurfaceType = 'asphalt';
  public fuelLiters: number;

  // Exposed chassis transform (updated every physics step with zero allocation)
  public readonly position = new THREE.Vector3();
  public readonly quaternion = new THREE.Quaternion();
  public readonly linearVelocity = new THREE.Vector3();
  public readonly angularVelocity = new THREE.Vector3();

  private physics: PhysicsManager;
  private surfaceQuery: SurfaceQueryFn;
  private shiftCooldown = 0;
  private absPhase = 0;
  private prevSpeedMs = 0;

  // Pre-allocated scratch math objects (Zero GC in physics loop)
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

    for (const w of spec.wheels) {
      this.wheels.push({
        name: w.name,
        isFront: w.isFront,
        isLeft: w.isLeft,
        grounded: false,
        compression: 0,
        prevCompression: 0,
        suspensionLength: spec.suspension.restLength,
        steerAngle: 0,
        spinAngle: 0,
        angularVelocity: 0,
        slipRatio: 0,
        slipAngle: 0,
        skidIntensity: 0,
        normalLoad: 0,
        surface: 'asphalt',
        worldContact: new THREE.Vector3(),
        localWheelCenter: new THREE.Vector3(
          w.anchor[0],
          w.anchor[1] - spec.suspension.restLength,
          w.anchor[2]
        ),
      });
    }

    this.syncTransformFromBody();
  }

  resetTo(pos: THREE.Vector3, yawRad: number): void {
    const halfYaw = yawRad * 0.5;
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
    for (const w of this.wheels) {
      w.compression = 0;
      w.prevCompression = 0;
      w.suspensionLength = this.spec.suspension.restLength;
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
    this.syncTransformFromBody();

    // Detect sharp velocity change for collision audio/feedback
    this._velDelta.subVectors(this.linearVelocity, this._prevLinVel);
    const accelJump = this._velDelta.length();
    if (accelJump > 3.2 && this.prevSpeedMs > 2.5) {
      this.lastCollisionImpulse = Math.min(1.0, (accelJump - 3.0) / 14.0);
    } else {
      this.lastCollisionImpulse *= Math.max(0, 1 - dt * 10);
    }
    this._prevLinVel.copy(this.linearVelocity);

    // Local chassis basis vectors (Three.js convention: forward = -Z, right = +X, up = +Y)
    this._forwardDir.set(0, 0, -1).applyQuaternion(this.quaternion).normalize();
    this._rightDir.set(1, 0, 0).applyQuaternion(this.quaternion).normalize();
    this._upDir.set(0, 1, 0).applyQuaternion(this.quaternion).normalize();
    this._downDir.copy(this._upDir).negate();

    this.forwardSpeedMs = this.linearVelocity.dot(this._forwardDir);
    this.speedMs = this.linearVelocity.length();
    this.speedKmh = this.speedMs * 3.6;
    this.prevSpeedMs = this.speedMs;

    // 1. Speed-dependent steering response
    const speedRatio = Math.min(1, this.speedKmh / 140);
    const maxAngleNow =
      this.spec.steering.maxSteerAngleRad *
      (1 - speedRatio * (1 - this.spec.steering.highSpeedSteerFactor));

    const targetSteer = -THREE.MathUtils.clamp(input.steer, -1, 1); // +steerAngle turns left (+Y rot)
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

    // 2. Automatic Drive / Reverse state & 10-speed gearbox
    const hasFuel = this.fuelLiters > 0.01;
    let effectiveThrottle = hasFuel ? input.throttle : 0;
    let effectiveBrake = input.brake;

    if (this.gear === -1) {
      // Currently in Reverse: S accelerates backward, W brakes to stop then shifts to D1
      if (input.throttle > 0.05) {
        if (this.forwardSpeedMs < -0.6) {
          effectiveThrottle = 0;
          effectiveBrake = input.throttle;
        } else {
          this.gear = 1;
        }
      } else if (input.brake > 0.05) {
        effectiveThrottle = hasFuel ? input.brake * 0.72 : 0;
        effectiveBrake = 0;
      }
    } else {
      // Forward gear: pressing S while nearly stopped engages Reverse
      if (input.brake > 0.15 && this.forwardSpeedMs < 0.65 && input.throttle < 0.05) {
        this.gear = -1;
        effectiveThrottle = hasFuel ? input.brake * 0.72 : 0;
        effectiveBrake = 0;
      }
    }

    // Update automatic gear & RPM
    this.shiftCooldown = Math.max(0, this.shiftCooldown - dt);
    const absForwardSpeed = Math.abs(this.forwardSpeedMs);
    const wheelRps = absForwardSpeed / (2 * Math.PI * this.spec.wheelRadius);
    const currentRatio =
      this.gear === -1
        ? this.spec.powertrain.reverseRatio
        : this.spec.powertrain.gearRatios[Math.max(0, Math.min(this.spec.powertrain.gearRatios.length - 1, this.gear - 1))];

    const drivetrainRpm = wheelRps * 60 * currentRatio * this.spec.powertrain.finalDrive;
    const torqueConverterRpm =
      this.spec.powertrain.idleRpm +
      effectiveThrottle * 1650 +
      Math.max(0, drivetrainRpm - this.spec.powertrain.idleRpm);
    const targetRpm = THREE.MathUtils.clamp(
      Math.max(drivetrainRpm, torqueConverterRpm),
      this.spec.powertrain.idleRpm,
      this.spec.powertrain.redlineRpm
    );
    this.rpm = THREE.MathUtils.lerp(this.rpm, targetRpm, Math.min(1, dt * 11));

    if (this.gear >= 1 && this.shiftCooldown <= 0) {
      const maxGear = this.spec.powertrain.gearRatios.length;
      if (this.rpm > this.spec.powertrain.shiftUpRpm && this.gear < maxGear && effectiveThrottle > 0.1) {
        this.gear++;
        this.shiftCooldown = 0.32;
      } else if (this.rpm < this.spec.powertrain.shiftDownRpm && this.gear > 1) {
        this.gear--;
        this.shiftCooldown = 0.28;
      }
    }

    // Fuel consumption
    if (hasFuel) {
      const idleBurn = 0.00045 * dt;
      const loadBurn =
        (this.spec.powertrain.fuelConsumptionRate / 100000) *
        absForwardSpeed *
        dt *
        (0.55 + effectiveThrottle * 1.15);
      this.fuelLiters = Math.max(0, this.fuelLiters - idleBurn - loadBurn);
    }

    // Engine torque curve factor (V8 strong low-mid; TT-V6 broad flat plateau)
    const rpmNorm = (this.rpm - this.spec.powertrain.idleRpm) / (this.spec.powertrain.redlineRpm - this.spec.powertrain.idleRpm);
    let torqueCurve = 0.78 + 0.32 * Math.sin(Math.min(1, Math.max(0, rpmNorm)) * Math.PI * 0.92);
    if (this.spec.audioProfile === 'v6_tt') {
      // Twin-turbo flat high torque plateau from 1800-5000 RPM
      torqueCurve = 0.86 + 0.24 * Math.sin(Math.min(1, Math.max(0, rpmNorm + 0.1)) * Math.PI * 0.85);
    }

    // Top speed limiter
    const topSpeedMs = this.spec.powertrain.topSpeedKmh / 3.6;
    const speedLimiter =
      this.gear === -1
        ? THREE.MathUtils.clamp(1 - Math.max(0, absForwardSpeed - 11) / 4, 0, 1)
        : THREE.MathUtils.clamp(1 - Math.max(0, absForwardSpeed - (topSpeedMs - 6)) / 6, 0, 1);

    const driveSign = this.gear === -1 ? -1 : 1;
    // Lower gears multiply drive force authentically while clamping peak tire force
    const gearBoost = Math.min(2.15, 0.55 + currentRatio * 0.34);
    const totalDriveForce =
      driveSign *
      effectiveThrottle *
      this.spec.powertrain.maxEngineForce *
      torqueCurve *
      gearBoost *
      speedLimiter;

    // ABS modulation under heavy braking at speed
    this.absPhase += dt * 88;
    const wantsAbs = effectiveBrake > 0.78 && this.speedKmh > 18 && !input.handbrake;
    this.absActive = wantsAbs && this.groundedWheels >= 2;
    const absFactor = this.absActive ? 0.78 + 0.22 * Math.sin(this.absPhase) : 1.0;

    // 3. Per-wheel raycasts & suspension compression
    const susp = this.spec.suspension;
    const maxRayLength = susp.restLength + this.spec.wheelRadius + 0.08;
    let grounded = 0;
    let skidSum = 0;

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      const mount = this.spec.wheels[i];
      w.prevCompression = w.compression;

      // Wheel steer angle with subtle Ackermann geometry
      if (w.isFront) {
        const ackermannBoost =
          (w.isLeft && this.steerAngle > 0) || (!w.isLeft && this.steerAngle < 0) ? 1.07 : 0.94;
        w.steerAngle = this.steerAngle * ackermannBoost;
      } else {
        w.steerAngle = 0;
      }

      // Compute suspension anchor in world space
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

      // Analytical terrain safety fallback (if streaming collider hasn't spawned yet on spawn frame)
      const surfSample = this.surfaceQuery(this._wheelWorldOrigin.x, this._wheelWorldOrigin.z);
      w.surface = surfSample.surface;

      let effectiveHit = hit;
      let hitToi = this._rayHit.toi;
      let contactY = this._rayHit.pointY;

      if (!hit && this._upDir.y > 0.45) {
        const verticalDist = this._wheelWorldOrigin.y - surfSample.height;
        if (verticalDist > 0 && verticalDist <= maxRayLength) {
          effectiveHit = true;
          hitToi = verticalDist / Math.max(0.5, this._upDir.y);
          this._rayHit.pointX = this._wheelWorldOrigin.x;
          this._rayHit.pointY = surfSample.height;
          this._rayHit.pointZ = this._wheelWorldOrigin.z;
          this._rayHit.normalX = 0;
          this._rayHit.normalY = 1;
          this._rayHit.normalZ = 0;
          contactY = surfSample.height;
        }
      }

      if (effectiveHit && hitToi <= susp.restLength + this.spec.wheelRadius) {
        w.grounded = true;
        grounded++;
        const rawSuspLen = hitToi - this.spec.wheelRadius;
        const clampedLen = THREE.MathUtils.clamp(
          rawSuspLen,
          susp.restLength - susp.maxTravel,
          susp.restLength
        );
        w.suspensionLength = clampedLen;
        w.compression = susp.restLength - clampedLen;
        w.worldContact.set(this._rayHit.pointX, contactY, this._rayHit.pointZ);

        // Spring + asymmetric compression/rebound damper
        const springK = w.isFront ? susp.stiffnessFront : susp.stiffnessRear;
        const compVel = (w.compression - w.prevCompression) / dt;
        const damperC = compVel >= 0 ? susp.dampingCompression : susp.dampingRebound;
        let suspForce = springK * w.compression + damperC * compVel;

        // Progressive bump-stop near full compression to prevent bottoming out on dips/curbs
        if (w.compression > susp.maxTravel * 0.8) {
          const excess = (w.compression - susp.maxTravel * 0.8) / (susp.maxTravel * 0.2);
          suspForce += excess * excess * springK * 0.35;
        }

        w.normalLoad = Math.max(0, suspForce);
      } else {
        w.grounded = false;
        w.compression = 0;
        w.suspensionLength = THREE.MathUtils.lerp(w.suspensionLength, susp.restLength, Math.min(1, dt * 12));
        w.normalLoad = 0;
        w.skidIntensity = 0;
        w.slipRatio = 0;
        w.slipAngle = 0;
      }

      // Update local wheel center position for 3D visual binding
      w.localWheelCenter.set(mount.anchor[0], mount.anchor[1] - w.suspensionLength, mount.anchor[2]);
    }

    this.groundedWheels = grounded;
    if (grounded > 0) {
      this.currentSurface = this.wheels[0].grounded ? this.wheels[0].surface : this.wheels[2].surface;
    }

    // 4. Anti-roll bar stabilization (left-right differential spring force)
    const applyAntiRoll = (leftIdx: number, rightIdx: number, stiffness: number) => {
      const wl = this.wheels[leftIdx];
      const wr = this.wheels[rightIdx];
      const diff = wl.compression - wr.compression;
      const arbForce = diff * stiffness;
      if (wl.grounded) wl.normalLoad = Math.max(0, wl.normalLoad + arbForce);
      if (wr.grounded) wr.normalLoad = Math.max(0, wr.normalLoad - arbForce);
    };
    applyAntiRoll(0, 1, susp.antiRollFront);
    applyAntiRoll(2, 3, susp.antiRollRear);

    // 5. Apply suspension + tire longitudinal & lateral forces at contact patches
    const gripLongBase = this.spec.tires.peakGripLongitudinal;
    const gripLatBase = this.spec.tires.peakGripLateral;

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      if (!w.grounded) {
        // Free-spinning wheel slows gently in air
        w.angularVelocity *= Math.max(0, 1 - dt * 1.5);
        w.spinAngle += w.angularVelocity * dt;
        continue;
      }

      // Velocity of chassis at wheel contact patch: v_contact = v_lin + omega x r
      this._rVec.subVectors(w.worldContact, this.position);
      this._angCrossR.crossVectors(this.angularVelocity, this._rVec);
      this._contactVel.addVectors(this.linearVelocity, this._angCrossR);

      // Wheel forward and right directions in world space
      this._steerQuat.setFromAxisAngle(this._upDir, w.steerAngle);
      this._wheelForward.copy(this._forwardDir).applyQuaternion(this._steerQuat).normalize();
      this._wheelRight.copy(this._rightDir).applyQuaternion(this._steerQuat).normalize();

      const vLong = this._contactVel.dot(this._wheelForward);
      const vLat = this._contactVel.dot(this._wheelRight);

      const surfaceMu = SURFACE_GRIP[w.surface];
      const rollMult = SURFACE_ROLLING[w.surface];

      // Drive force share (front/rear torque split)
      const axleSplit = w.isFront
        ? this.spec.powertrain.frontTorqueSplit * 0.5
        : (1 - this.spec.powertrain.frontTorqueSplit) * 0.5;
      let fLong = totalDriveForce * axleSplit;

      // Engine braking when coasting
      if (effectiveThrottle < 0.03 && Math.abs(vLong) > 0.3) {
        fLong -= Math.sign(vLong) * 320;
      }

      // Rolling resistance
      fLong -= vLong * this.spec.tires.rollingResistance * w.normalLoad * rollMult * 0.14;

      // Service brakes (62% front bias, 38% rear) with ABS modulation
      if (effectiveBrake > 0.01) {
        const brakeBias = w.isFront ? 0.31 : 0.19;
        const maxBrakeHere = this.spec.powertrain.maxBrakeForce * brakeBias * effectiveBrake * absFactor;
        if (Math.abs(vLong) > 0.15) {
          fLong -= Math.sign(vLong) * maxBrakeHere;
        } else {
          // Smooth stop hold without jitter
          fLong -= vLong * this.spec.massKg * 3.5;
        }
      }

      // Handbrake locks rear wheels and reduces rear lateral grip
      let latGripFactor = 1.0;
      if (input.handbrake && !w.isFront) {
        latGripFactor = 0.34;
        if (Math.abs(vLong) > 0.15) {
          fLong -= Math.sign(vLong) * this.spec.powertrain.handbrakeForce * 0.5;
        } else {
          fLong -= vLong * this.spec.massKg * 5.0;
        }
      }

      // Lateral cornering force (smooth Pacejka-style atan saturation)
      const denomSpeed = Math.max(Math.abs(vLong), 1.6);
      const slipAngle = Math.atan2(vLat, denomSpeed);
      w.slipAngle = slipAngle;

      const maxLatForce = w.normalLoad * gripLatBase * surfaceMu * latGripFactor;
      const maxLongForce = w.normalLoad * gripLongBase * surfaceMu;

      let fLat = -Math.atan(slipAngle * this.spec.tires.corneringStiffness * 0.55) * (2 / Math.PI) * maxLatForce;

      // Extra low-speed lateral damping so parked heavy SUV doesn't drift sideways on slopes
      if (Math.abs(vLong) < 1.2 && Math.abs(vLat) < 1.0) {
        fLat = THREE.MathUtils.clamp(-vLat * w.normalLoad * 0.95, -maxLatForce, maxLatForce);
      }

      // Combined traction circle clamp
      const normLong = maxLongForce > 1 ? fLong / maxLongForce : 0;
      const normLat = maxLatForce > 1 ? fLat / maxLatForce : 0;
      const combined = Math.hypot(normLong, normLat);
      if (combined > 1.0) {
        fLong /= combined;
        fLat /= combined;
        w.skidIntensity = THREE.MathUtils.clamp((combined - 1.0) * 1.15, 0, 1);
      } else {
        const lateralSkid = Math.max(0, Math.abs(slipAngle) - 0.17) * 2.2 * Math.min(1, this.speedKmh / 25);
        w.skidIntensity = THREE.MathUtils.clamp(lateralSkid, 0, 1);
      }

      skidSum += w.skidIntensity;

      // Wheel visual spin angular velocity
      if (input.handbrake && !w.isFront) {
        w.angularVelocity = 0;
      } else {
        w.angularVelocity = vLong / this.spec.wheelRadius;
      }
      w.spinAngle += w.angularVelocity * dt;

      // Combine suspension + tire forces in world space
      // Apply lateral/longitudinal slightly higher than ground (near roll center) to tune realistic luxury SUV body roll without tipping over
      this._forceVec
        .set(0, 0, 0)
        .addScaledVector(this._upDir, w.normalLoad)
        .addScaledVector(this._wheelForward, fLong)
        .addScaledVector(this._wheelRight, fLat);

      this._forcePoint.copy(w.worldContact).addScaledVector(this._upDir, 0.24);

      this.body.addForceAtPoint(
        { x: this._forceVec.x, y: this._forceVec.y, z: this._forceVec.z },
        { x: this._forcePoint.x, y: this._forcePoint.y, z: this._forcePoint.z },
        true
      );
    }

    this.avgSkidIntensity = skidSum * 0.25;

    // 6. Aerodynamic drag & mild downforce
    const airDensity = 1.225;
    const dragMag =
      0.5 *
      airDensity *
      this.spec.powertrain.dragCoefficient *
      this.spec.powertrain.frontalArea *
      this.speedMs *
      this.speedMs;
    if (this.speedMs > 0.2) {
      const invSpeed = 1 / this.speedMs;
      this.body.addForce(
        {
          x: -this.linearVelocity.x * invSpeed * dragMag,
          y: -this.linearVelocity.y * invSpeed * dragMag - this.speedMs * this.speedMs * 1.4,
          z: -this.linearVelocity.z * invSpeed * dragMag,
        },
        true
      );
    }

    // 7. Gentle anti-flip / uprighting safety torque only if extreme roll > 52 deg
    if (this._upDir.y < 0.62 && this._upDir.y > -0.2) {
      const rightTilt = this._rightDir.y;
      const forwardTilt = this._forwardDir.y;
      this.body.addTorque(
        {
          x: forwardTilt * this.spec.massKg * 3.5,
          y: 0,
          z: -rightTilt * this.spec.massKg * 4.0,
        },
        true
      );
    }
  }

  dispose(): void {
    this.physics.removeRigidBody(this.body);
  }
}
