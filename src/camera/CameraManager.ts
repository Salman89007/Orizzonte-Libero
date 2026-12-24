import * as THREE from 'three';
import { CameraMode, eventBus } from '../core/EventBus';
import { PhysicsManager, RaycastHitResult } from '../physics/PhysicsManager';
import { VehicleSpec } from '../vehicles/VehicleSpecs';
import { InputState } from '../input/InputManager';
import RAPIER from '@dimforge/rapier3d-compat';

export interface CameraTarget {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  linearVelocity: THREE.Vector3;
  forwardSpeedMs: number;
  spec: VehicleSpec;
  physicsBody: RAPIER.RigidBody;
}

const CAMERA_ORDER: CameraMode[] = ['chase', 'cockpit', 'hood', 'free'];

export class CameraManager {
  public readonly camera: THREE.PerspectiveCamera;
  public mode: CameraMode = 'chase';
  public showroomMode = false;

  public chaseDistance = 7.4;
  public chaseHeight = 2.65;

  private orbitYaw = 0;
  private orbitPitch = 0.14;
  private orbitReturnTimer = 0;
  private showroomAngle = 0.68;

  private freePos = new THREE.Vector3();
  private freeYaw = 0;
  private freePitch = -0.15;

  private currentPos = new THREE.Vector3();
  private currentLook = new THREE.Vector3();
  private smoothedYaw = 0;
  private initialized = false;

  // Pre-allocated scratch vectors
  private readonly _forward = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _up = new THREE.Vector3();
  private readonly _desiredPos = new THREE.Vector3();
  private readonly _desiredLook = new THREE.Vector3();
  private readonly _rayDir = new THREE.Vector3();
  private readonly _cockpitOffset = new THREE.Vector3();
  private readonly _euler = new THREE.Euler(0, 0, 0, 'YXZ');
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

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  setMode(mode: CameraMode, target?: CameraTarget): void {
    this.mode = mode;
    if (mode === 'free') {
      this.freePos.copy(this.camera.position);
      this._euler.setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.freeYaw = this._euler.y;
      this.freePitch = this._euler.x;
    } else if (mode === 'chase' && target) {
      this.orbitYaw = 0;
      this.orbitPitch = 0.14;
    }

    // Adjust FOV naturally for cockpit immersion vs wide chase view
    if (mode === 'cockpit') {
      this.camera.fov = 66;
    } else if (mode === 'hood') {
      this.camera.fov = 62;
    } else {
      this.camera.fov = 56;
    }
    this.camera.updateProjectionMatrix();
    eventBus.emit('camera:changed', { mode });
  }

  cycleMode(target?: CameraTarget): CameraMode {
    const idx = CAMERA_ORDER.indexOf(this.mode);
    const next = CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
    this.setMode(next, target);
    return next;
  }

  snapToTarget(target: CameraTarget): void {
    this._forward.set(0, 0, -1).applyQuaternion(target.quaternion);
    this.smoothedYaw = Math.atan2(-this._forward.x, -this._forward.z);
    this.currentPos.set(
      target.position.x - Math.sin(this.smoothedYaw) * -this.chaseDistance,
      target.position.y + this.chaseHeight,
      target.position.z - Math.cos(this.smoothedYaw) * -this.chaseDistance
    );
    this.currentLook.copy(target.position).add(new THREE.Vector3(0, 1.35, 0));
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
    this.initialized = true;
  }

  update(
    dt: number,
    target: CameraTarget,
    input: InputState,
    physics: PhysicsManager,
    getTerrainHeight: (x: number, z: number) => number
  ): void {
    if (!this.initialized) {
      this.snapToTarget(target);
    }

    if (this.showroomMode) {
      this.updateShowroom(dt, target, input);
      return;
    }

    switch (this.mode) {
      case 'chase':
        this.updateChase(dt, target, input, physics, getTerrainHeight);
        break;
      case 'cockpit':
        this.updateCockpit(dt, target, input);
        break;
      case 'hood':
        this.updateHood(dt, target);
        break;
      case 'free':
        this.updateFree(dt, input, getTerrainHeight);
        break;
    }
  }

  private updateShowroom(dt: number, target: CameraTarget, input: InputState): void {
    if (Math.abs(input.cameraOrbitX) > 0.0001) {
      this.showroomAngle -= input.cameraOrbitX * 1.4;
    } else {
      this.showroomAngle += dt * 0.22;
    }
    const radius = 6.2;
    const camX = target.position.x + Math.sin(this.showroomAngle) * radius;
    const camZ = target.position.z + Math.cos(this.showroomAngle) * radius;
    const camY = target.position.y + 1.85;

    this.currentPos.lerp(this._desiredPos.set(camX, camY, camZ), Math.min(1, dt * 6));
    this._desiredLook.set(target.position.x, target.position.y + 1.05, target.position.z);
    this.currentLook.lerp(this._desiredLook, Math.min(1, dt * 8));

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  private updateChase(
    dt: number,
    target: CameraTarget,
    input: InputState,
    physics: PhysicsManager,
    getTerrainHeight: (x: number, z: number) => number
  ): void {
    // Handle manual orbit & scroll zoom
    if (Math.abs(input.cameraOrbitX) > 0.0001 || Math.abs(input.cameraOrbitY) > 0.0001) {
      this.orbitYaw -= input.cameraOrbitX;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + input.cameraOrbitY, -0.08, 0.72);
      this.orbitReturnTimer = 2.4;
    } else if (Math.abs(target.forwardSpeedMs) > 2.5) {
      this.orbitReturnTimer = Math.max(0, this.orbitReturnTimer - dt);
      if (this.orbitReturnTimer <= 0) {
        this.orbitYaw = THREE.MathUtils.lerp(this.orbitYaw, 0, Math.min(1, dt * 2.5));
        this.orbitPitch = THREE.MathUtils.lerp(this.orbitPitch, 0.14, Math.min(1, dt * 2.5));
      }
    }

    if (Math.abs(input.cameraZoomDelta) > 0.0001) {
      this.chaseDistance = THREE.MathUtils.clamp(this.chaseDistance + input.cameraZoomDelta, 4.6, 12.5);
    }

    // Vehicle heading yaw (forward is -Z in vehicle local space)
    this._forward.set(0, 0, -1).applyQuaternion(target.quaternion);
    const vehicleYaw = Math.atan2(-this._forward.x, -this._forward.z);

    // Smooth yaw follow (slower when reversing so camera doesn't snap around abruptly)
    let yawDiff = vehicleYaw - this.smoothedYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    const followSpeed = target.forwardSpeedMs < -1.5 ? 1.8 : 5.4;
    this.smoothedYaw += yawDiff * Math.min(1, dt * followSpeed);

    // Dynamic speed pullback + subtle FOV sense of speed
    const speedFactor = THREE.MathUtils.clamp(Math.abs(target.forwardSpeedMs) / 48, 0, 1);
    const dynamicDist = this.chaseDistance + speedFactor * 1.15;
    const targetFov = 56 + speedFactor * 8;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 4));
      this.camera.updateProjectionMatrix();
    }

    const totalYaw = this.smoothedYaw + this.orbitYaw;
    const cosPitch = Math.cos(this.orbitPitch);
    const sinPitch = Math.sin(this.orbitPitch);

    // Behind vehicle is +sin(yaw), +cos(yaw) because forward is (-sin(yaw), -cos(yaw))
    const offsetX = Math.sin(totalYaw) * dynamicDist * cosPitch;
    const offsetZ = Math.cos(totalYaw) * dynamicDist * cosPitch;
    const offsetY = this.chaseHeight + dynamicDist * sinPitch * 0.72;

    const lookOff = target.spec.cameras.chaseLookOffset;
    this._desiredLook.set(
      target.position.x + lookOff[0],
      target.position.y + lookOff[1],
      target.position.z + lookOff[2]
    );

    this._desiredPos.set(
      target.position.x + offsetX,
      target.position.y + offsetY,
      target.position.z + offsetZ
    );

    // Multi-point terrain clearance along the chase boom (prevents hillside crest occlusion!)
    let minCamY = getTerrainHeight(this._desiredPos.x, this._desiredPos.z) + 1.25;
    for (let s = 1; s <= 4; s++) {
      const frac = s * 0.2;
      const sx = THREE.MathUtils.lerp(this._desiredLook.x, this._desiredPos.x, frac);
      const sz = THREE.MathUtils.lerp(this._desiredLook.z, this._desiredPos.z, frac);
      const sh = getTerrainHeight(sx, sz) + 1.05;
      if (sh > minCamY) minCamY = sh;
    }
    if (this._desiredPos.y < minCamY) {
      this._desiredPos.y = minCamY;
    }

    // Physics raycast occlusion prevention (buildings, bridges, tunnel ceiling, cliffs)
    this._rayDir.subVectors(this._desiredPos, this._desiredLook);
    const rayDist = this._rayDir.length();
    if (rayDist > 0.5) {
      this._rayDir.multiplyScalar(1 / rayDist);
      const hit = physics.castRayInto(
        this._desiredLook.x,
        this._desiredLook.y,
        this._desiredLook.z,
        this._rayDir.x,
        this._rayDir.y,
        this._rayDir.z,
        rayDist,
        this._rayHit,
        target.physicsBody
      );
      if (hit && this._rayHit.toi < rayDist - 0.35) {
        const safeDist = Math.max(2.0, this._rayHit.toi - 0.45);
        this._desiredPos.copy(this._desiredLook).addScaledVector(this._rayDir, safeDist);
      }
    }

    const posLerp = Math.min(1, dt * 9.5);
    const lookLerp = Math.min(1, dt * 13.0);
    this.currentPos.lerp(this._desiredPos, posLerp);
    this.currentLook.lerp(this._desiredLook, lookLerp);

    // Hard post-lerp ground guard so smooth damping NEVER dips inside a green terrain triangle!
    const finalGround = getTerrainHeight(this.currentPos.x, this.currentPos.z);
    if (this.currentPos.y < finalGround + 1.15) {
      this.currentPos.y = finalGround + 1.15;
    }

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  private updateCockpit(dt: number, target: CameraTarget, input: InputState): void {
    // Allow subtle driver head look-around with mouse drag or right stick
    if (Math.abs(input.cameraOrbitX) > 0.0001 || Math.abs(input.cameraOrbitY) > 0.0001) {
      this.orbitYaw = THREE.MathUtils.clamp(this.orbitYaw - input.cameraOrbitX, -1.25, 1.25);
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch - input.cameraOrbitY, -0.35, 0.32);
      this.orbitReturnTimer = 1.6;
    } else {
      this.orbitReturnTimer = Math.max(0, this.orbitReturnTimer - dt);
      if (this.orbitReturnTimer <= 0) {
        this.orbitYaw = THREE.MathUtils.lerp(this.orbitYaw, 0, Math.min(1, dt * 4));
        this.orbitPitch = THREE.MathUtils.lerp(this.orbitPitch, -0.04, Math.min(1, dt * 4));
      }
    }

    const eye = target.spec.cameras.cockpitEye;
    this._cockpitOffset.set(eye[0], eye[1], eye[2]).applyQuaternion(target.quaternion);
    this.camera.position.copy(target.position).add(this._cockpitOffset);

    // Apply vehicle orientation + driver head look
    this.camera.quaternion.copy(target.quaternion);
    if (Math.abs(this.orbitYaw) > 0.001 || Math.abs(this.orbitPitch) > 0.001) {
      this._euler.set(this.orbitPitch, this.orbitYaw, 0, 'YXZ');
      const headQ = new THREE.Quaternion().setFromEuler(this._euler);
      this.camera.quaternion.multiply(headQ);
    }
  }

  private updateHood(_dt: number, target: CameraTarget): void {
    const eye = target.spec.cameras.hoodEye;
    this._cockpitOffset.set(eye[0], eye[1], eye[2]).applyQuaternion(target.quaternion);
    this.camera.position.copy(target.position).add(this._cockpitOffset);

    this._forward.set(0, -0.05, -24).applyQuaternion(target.quaternion).add(this.camera.position);
    this._up.set(0, 1, 0).applyQuaternion(target.quaternion);
    this.camera.up.copy(this._up);
    this.camera.lookAt(this._forward);
    this.camera.up.set(0, 1, 0);
  }

  private updateFree(
    dt: number,
    input: InputState,
    getTerrainHeight: (x: number, z: number) => number
  ): void {
    this.freeYaw -= input.cameraOrbitX * 1.1;
    this.freePitch = THREE.MathUtils.clamp(this.freePitch - input.cameraOrbitY * 1.1, -1.4, 1.4);

    this._euler.set(this.freePitch, this.freeYaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this._euler);

    const speed = (input.freeBoost ? 75 : 24) * dt;
    this._forward.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this._right.set(1, 0, 0).applyQuaternion(this.camera.quaternion);

    this.freePos.addScaledVector(this._forward, input.freeForward * speed);
    this.freePos.addScaledVector(this._right, input.freeRight * speed);
    this.freePos.y += input.freeUp * speed;

    const minGround = getTerrainHeight(this.freePos.x, this.freePos.z) + 0.6;
    if (this.freePos.y < minGround) this.freePos.y = minGround;

    this.camera.position.copy(this.freePos);
  }
}
