import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export interface RaycastHitResult {
  hit: boolean;
  toi: number;
  pointX: number;
  pointY: number;
  pointZ: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  colliderHandle: number;
}

export class PhysicsManager {
  public world!: RAPIER.World;
  public initialized = false;
  private fixedStep = 1 / 60;
  private accumulator = 0;
  private staticColliders = new Map<string, RAPIER.Collider[]>();
  private reusableRay!: RAPIER.Ray;

  async init(): Promise<void> {
    if (this.initialized) return;
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.integrationParameters.dt = this.fixedStep;
    this.world.integrationParameters.numSolverIterations = 6;
    this.reusableRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this.initialized = true;
  }

  getFixedStep(): number {
    return this.fixedStep;
  }

  /**
   * Steps the physics world using a clamped fixed timestep to ensure deterministic suspension stability.
   */
  step(dt: number, onPreSubstep: (fixedDt: number) => void): number {
    const clampedDt = Math.min(dt, 0.05);
    this.accumulator += clampedDt;
    let substeps = 0;
    const maxSubsteps = 3;

    while (this.accumulator >= this.fixedStep && substeps < maxSubsteps) {
      onPreSubstep(this.fixedStep);
      this.world.step();
      this.accumulator -= this.fixedStep;
      substeps++;
    }
    return substeps;
  }

  /**
   * Registers a chunk's terrain trimesh + building/prop colliders under a chunk key for streaming disposal.
   */
  addChunkTrimesh(
    chunkKey: string,
    vertices: Float32Array,
    indices: Uint32Array,
    friction = 0.9
  ): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.trimesh(vertices, indices)
      .setFriction(friction)
      .setRestitution(0.05);
    const collider = this.world.createCollider(desc);
    this.trackCollider(chunkKey, collider);
    return collider;
  }

  addStaticBox(
    groupKey: string,
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    yawRad = 0,
    friction = 0.6
  ): RAPIER.Collider {
    const halfYaw = yawRad * 0.5;
    const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setTranslation(cx, cy, cz)
      .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) })
      .setFriction(friction)
      .setRestitution(0.12);
    const collider = this.world.createCollider(desc);
    this.trackCollider(groupKey, collider);
    return collider;
  }

  addStaticCylinder(
    groupKey: string,
    cx: number,
    cy: number,
    cz: number,
    halfHeight: number,
    radius: number
  ): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.cylinder(halfHeight, radius)
      .setTranslation(cx, cy, cz)
      .setFriction(0.65)
      .setRestitution(0.18);
    const collider = this.world.createCollider(desc);
    this.trackCollider(groupKey, collider);
    return collider;
  }

  addStaticSphere(
    groupKey: string,
    cx: number,
    cy: number,
    cz: number,
    radius: number
  ): RAPIER.Collider {
    const desc = RAPIER.ColliderDesc.ball(radius)
      .setTranslation(cx, cy, cz)
      .setFriction(0.75)
      .setRestitution(0.14);
    const collider = this.world.createCollider(desc);
    this.trackCollider(groupKey, collider);
    return collider;
  }

  private trackCollider(groupKey: string, collider: RAPIER.Collider): void {
    let list = this.staticColliders.get(groupKey);
    if (!list) {
      list = [];
      this.staticColliders.set(groupKey, list);
    }
    list.push(collider);
  }

  removeColliderGroup(groupKey: string): void {
    const list = this.staticColliders.get(groupKey);
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      this.world.removeCollider(list[i], false);
    }
    this.staticColliders.delete(groupKey);
  }

  /**
   * Zero-GC raycast writing directly into `out` while optionally excluding a RigidBody (e.g. player chassis).
   */
  castRayInto(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxToi: number,
    out: RaycastHitResult,
    excludeBody?: RAPIER.RigidBody
  ): boolean {
    this.reusableRay.origin.x = ox;
    this.reusableRay.origin.y = oy;
    this.reusableRay.origin.z = oz;
    this.reusableRay.dir.x = dx;
    this.reusableRay.dir.y = dy;
    this.reusableRay.dir.z = dz;

    const hit = this.world.castRayAndGetNormal(
      this.reusableRay,
      maxToi,
      true,
      undefined,
      undefined,
      undefined,
      excludeBody
    );

    if (!hit) {
      out.hit = false;
      out.toi = maxToi;
      return false;
    }

    const toi = hit.timeOfImpact;
    out.hit = true;
    out.toi = toi;
    out.pointX = ox + dx * toi;
    out.pointY = oy + dy * toi;
    out.pointZ = oz + dz * toi;
    out.normalX = hit.normal.x;
    out.normalY = hit.normal.y;
    out.normalZ = hit.normal.z;
    out.colliderHandle = hit.collider.handle;
    return true;
  }

  createDynamicVehicleBody(
    position: THREE.Vector3,
    yawRad: number,
    halfExtents: [number, number, number],
    colliderOffsetY: number,
    massKg: number
  ): { body: RAPIER.RigidBody; collider: RAPIER.Collider } {
    const halfYaw = yawRad * 0.5;
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(position.x, position.y, position.z)
      .setRotation({ x: 0, y: Math.sin(halfYaw), z: 0, w: Math.cos(halfYaw) })
      .setLinearDamping(0.06)
      .setAngularDamping(0.65)
      .setCanSleep(false)
      .setCcdEnabled(true);

    const body = this.world.createRigidBody(bodyDesc);

    // Compute volume and density so mass matches exact SUV spec
    const hx = halfExtents[0];
    const hy = halfExtents[1];
    const hz = halfExtents[2];
    const volume = 8 * hx * hy * hz;
    const density = massKg / Math.max(0.1, volume);

    const colliderDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setTranslation(0, colliderOffsetY, 0)
      .setDensity(density)
      .setFriction(0.28)
      .setRestitution(0.08);

    const collider = this.world.createCollider(colliderDesc, body);
    return { body, collider };
  }

  removeRigidBody(body: RAPIER.RigidBody): void {
    this.world.removeRigidBody(body);
  }
}
