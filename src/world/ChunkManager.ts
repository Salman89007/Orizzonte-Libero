import * as THREE from 'three';
import { TerrainSystem } from './TerrainSystem';
import { RoadNetwork } from './RoadNetwork';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { PhysicsManager } from '../physics/PhysicsManager';
import { WorldPropFactory } from './WorldProps';
import { AssetManager } from '../core/AssetManager';

interface LoadedChunk {
  cx: number;
  cz: number;
  key: string;
  lod: number; // 0 = near high-detail, 1 = mid/far low-detail
  hasPhysics: boolean;
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
}

export const CHUNK_SIZE = 256;

/**
 * Spatial grid streaming system for the 4km x 4km pure Alpine off-road open world.
 * Streams terrain meshes (with LOD), Rapier terrain trimeshes, and REAL solid Rapier
 * colliders for every tree trunk, boulder, rock, streetlamp pole & road sign inside active physics chunks.
 */
export class ChunkManager {
  public readonly root = new THREE.Group();
  private chunks = new Map<string, LoadedChunk>();

  private terrain: TerrainSystem;
  private roads: RoadNetwork;
  private materials: MaterialLibrary;
  private physics: PhysicsManager;
  private props: WorldPropFactory;

  public chunkRadius = 4;
  public vegetationScale = 0.85;

  private lastPlayerCx = 99999;
  private lastPlayerCz = 99999;

  constructor(
    terrain: TerrainSystem,
    roads: RoadNetwork,
    materials: MaterialLibrary,
    physics: PhysicsManager,
    props: WorldPropFactory
  ) {
    this.terrain = terrain;
    this.roads = roads;
    this.materials = materials;
    this.physics = physics;
    this.props = props;
    this.root.name = 'StreamedWorldChunks';
  }

  getActiveChunkCount(): number {
    return this.chunks.size;
  }

  setStreamingConfig(radius: number, vegetationScale: number): void {
    const changed =
      this.chunkRadius !== radius || Math.abs(this.vegetationScale - vegetationScale) > 0.05;
    this.chunkRadius = radius;
    this.vegetationScale = vegetationScale;
    if (changed) {
      this.reloadAllChunks();
    }
  }

  reloadAllChunks(): void {
    const prevKeys = Array.from(this.chunks.entries());
    for (const [key, chunk] of prevKeys) {
      this.unloadChunk(key, chunk);
    }
    this.lastPlayerCx = 99999;
    this.lastPlayerCz = 99999;
  }

  /**
   * Synchronously ensures the immediate 3x3 chunks around (x, z) exist with full solid colliders.
   */
  preloadAround(x: number, z: number): void {
    const pcx = Math.floor(x / CHUNK_SIZE);
    const pcz = Math.floor(z / CHUNK_SIZE);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const key = `${pcx + dx}_${pcz + dz}`;
        const existing = this.chunks.get(key);
        if (existing && existing.lod === 0 && existing.hasPhysics) continue;
        if (existing) this.unloadChunk(key, existing);
        this.ensureChunk(pcx + dx, pcz + dz, 0, true);
      }
    }
    this.lastPlayerCx = pcx;
    this.lastPlayerCz = pcz;
  }

  update(playerPos: THREE.Vector3): void {
    const pcx = Math.floor(playerPos.x / CHUNK_SIZE);
    const pcz = Math.floor(playerPos.z / CHUNK_SIZE);

    const r = this.chunkRadius;
    const minWorldChunk = -8;
    const maxWorldChunk = 7;

    // 1. Unload out-of-range chunks + detach distant physics colliders
    for (const [key, chunk] of this.chunks) {
      const dist = Math.max(Math.abs(chunk.cx - pcx), Math.abs(chunk.cz - pcz));
      if (dist > r + 1) {
        this.unloadChunk(key, chunk);
      } else {
        const shouldHavePhysics = dist <= 1;
        if (chunk.hasPhysics && !shouldHavePhysics) {
          this.physics.removeColliderGroup(chunk.key);
          chunk.hasPhysics = false;
        }
      }
    }

    // 2. Stream missing or upgraded chunks (max 2 per frame for zero stutter)
    let builtThisFrame = 0;
    for (let ring = 0; ring <= r && builtThisFrame < 2; ring++) {
      for (let dx = -ring; dx <= ring && builtThisFrame < 2; dx++) {
        for (let dz = -ring; dz <= ring && builtThisFrame < 2; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
          const cx = pcx + dx;
          const cz = pcz + dz;
          if (cx < minWorldChunk || cx > maxWorldChunk || cz < minWorldChunk || cz > maxWorldChunk) {
            continue;
          }

          const desiredLod = ring <= 1 ? 0 : 1;
          const desiredPhysics = ring <= 1;
          const key = `${cx}_${cz}`;
          const existing = this.chunks.get(key);

          if (!existing || existing.lod !== desiredLod || (desiredPhysics && !existing.hasPhysics)) {
            if (existing) {
              this.unloadChunk(key, existing);
            }
            this.ensureChunk(cx, cz, desiredLod, desiredPhysics);
            builtThisFrame++;
          }
        }
      }
    }

    this.lastPlayerCx = pcx;
    this.lastPlayerCz = pcz;
  }

  private ensureChunk(cx: number, cz: number, lod: number, withPhysics: boolean): void {
    const key = `${cx}_${cz}`;
    const group = new THREE.Group();
    group.name = `chunk_${key}`;

    const segments = lod === 0 ? 48 : 20;
    const originX = cx * CHUNK_SIZE;
    const originZ = cz * CHUNK_SIZE;
    const step = CHUNK_SIZE / segments;

    const vertCount = (segments + 1) * (segments + 1);
    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);

    const heights = new Float32Array(vertCount);
    const biomes: ReturnType<TerrainSystem['sample']>['biome'][] = new Array(vertCount);
    const tmpColor = new THREE.Color();

    let vIdx = 0;
    for (let iz = 0; iz <= segments; iz++) {
      const wz = originZ + iz * step;
      for (let ix = 0; ix <= segments; ix++) {
        const wx = originX + ix * step;
        const s = this.terrain.sample(wx, wz);
        heights[vIdx] = s.height;
        biomes[vIdx] = s.biome;

        positions[vIdx * 3] = wx;
        positions[vIdx * 3 + 1] = s.height;
        positions[vIdx * 3 + 2] = wz;

        uvs[vIdx * 2] = wx / 96;
        uvs[vIdx * 2 + 1] = wz / 96;
        vIdx++;
      }
    }

    const rowLen = segments + 1;
    for (let iz = 0; iz <= segments; iz++) {
      for (let ix = 0; ix <= segments; ix++) {
        const i = iz * rowLen + ix;
        const hL = heights[iz * rowLen + Math.max(0, ix - 1)];
        const hR = heights[iz * rowLen + Math.min(segments, ix + 1)];
        const hD = heights[Math.max(0, iz - 1) * rowLen + ix];
        const hU = heights[Math.min(segments, iz + 1) * rowLen + ix];
        const dx = (hR - hL) / (step * 2);
        const dz = (hU - hD) / (step * 2);
        const slopeY = 1 / Math.sqrt(dx * dx + 1 + dz * dz);

        this.terrain.getVertexColor(
          positions[i * 3],
          positions[i * 3 + 2],
          heights[i],
          slopeY,
          biomes[i],
          tmpColor
        );
        colors[i * 3] = tmpColor.r;
        colors[i * 3 + 1] = tmpColor.g;
        colors[i * 3 + 2] = tmpColor.b;
      }
    }

    const indexCount = segments * segments * 6;
    const indices = new Uint32Array(indexCount);
    let ptr = 0;
    for (let iz = 0; iz < segments; iz++) {
      for (let ix = 0; ix < segments; ix++) {
        const a = iz * rowLen + ix;
        const b = a + 1;
        const c = (iz + 1) * rowLen + ix;
        const d = c + 1;
        indices[ptr++] = a;
        indices[ptr++] = c;
        indices[ptr++] = b;
        indices[ptr++] = b;
        indices[ptr++] = c;
        indices[ptr++] = d;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeVertexNormals();

    const terrainMesh = new THREE.Mesh(geo, this.materials.terrainMaterial);
    terrainMesh.receiveShadow = true;
    terrainMesh.castShadow = lod === 0;
    group.add(terrainMesh);

    if (withPhysics) {
      this.physics.addChunkTrimesh(key, positions, indices, 0.9);
    }

    this.populateChunkProps(group, cx, cz, originX, originZ, lod, withPhysics, key);

    this.root.add(group);
    this.chunks.set(key, {
      cx,
      cz,
      key,
      lod,
      hasPhysics: withPhysics,
      group,
      terrainMesh,
    });
  }

  private seededRand(seed: number): () => number {
    let s = (seed ^ 0x9e3779b9) >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  private populateChunkProps(
    group: THREE.Group,
    cx: number,
    cz: number,
    originX: number,
    originZ: number,
    lod: number,
    withPhysics: boolean,
    chunkKey: string
  ): void {
    const rand = this.seededRand((cx * 73856093) ^ (cz * 19349663));
    const a = this.props.assets;

    const pineMatrices: THREE.Matrix4[] = [];
    const pineColors: THREE.Color[] = [];
    const cypressMatrices: THREE.Matrix4[] = [];
    const cypressColors: THREE.Color[] = [];
    const rockMatrices: THREE.Matrix4[] = [];
    const rockColors: THREE.Color[] = [];
    const grassMatrices: THREE.Matrix4[] = [];
    const grassColors: THREE.Color[] = [];
    const lampMatrices: THREE.Matrix4[] = [];
    const signMatrices: THREE.Matrix4[] = [];

    const dummy = new THREE.Object3D();

    // 1. Dense Alpine Pine & Mediterranean Cypress Forests (SOLID trunk colliders!)
    const baseTreeAttempts = Math.floor((lod === 0 ? 155 : 72) * this.vegetationScale);
    for (let i = 0; i < baseTreeAttempts; i++) {
      const wx = originX + rand() * CHUNK_SIZE;
      const wz = originZ + rand() * CHUNK_SIZE;
      const sample = this.terrain.sample(wx, wz);

      if (sample.height < 2.4 || sample.height > 138) continue;
      if (sample.biome === 'dirt_trail') continue;

      const rq = this.roads.query(wx, wz);
      if (rq.sample && rq.distance < rq.halfWidth + 4.8) continue;
      const pad = this.roads.queryFlatPad(wx, wz);
      if (pad.blend > 0.12) continue;
      // Keep immediate Alpine Basecamp Timber Lodge clearing open
      if (Math.hypot(wx + 24, wz - 14) < 20) continue;

      const scale = 0.72 + rand() * 0.72;
      const heightStretch = 0.88 + rand() * 0.34;
      dummy.position.set(wx, sample.height - 0.2, wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(scale, scale * heightStretch, scale);
      dummy.updateMatrix();

      // Organic per-tree color tint variation (avoids artificial flat-green clones)
      const tint = 0.8 + rand() * 0.42;
      const warmShift = (rand() - 0.5) * 0.12;

      if (sample.biome === 'meadow' || sample.biome === 'shore') {
        if (rand() < 0.52) {
          cypressMatrices.push(dummy.matrix.clone());
          cypressColors.push(new THREE.Color(tint * (0.95 + warmShift), tint, tint * 0.88));
          if (withPhysics) {
            this.physics.addStaticCylinder(
              chunkKey,
              wx,
              sample.height + 2.8 * scale,
              wz,
              3.0 * scale,
              Math.max(0.28, 0.38 * scale)
            );
          }
        } else {
          pineMatrices.push(dummy.matrix.clone());
          pineColors.push(new THREE.Color(tint * (0.92 + warmShift), tint * 1.02, tint * 0.86));
          if (withPhysics) {
            this.physics.addStaticCylinder(
              chunkKey,
              wx,
              sample.height + 3.0 * scale,
              wz,
              3.2 * scale,
              Math.max(0.32, 0.42 * scale)
            );
          }
        }
      } else if (sample.biome === 'forest' || sample.biome === 'alpine' || sample.biome === 'rock_ridge') {
        if (sample.height < 124 && (sample.biome !== 'rock_ridge' || rand() < 0.45)) {
          pineMatrices.push(dummy.matrix.clone());
          pineColors.push(new THREE.Color(tint * (0.88 + warmShift), tint, tint * 0.88));
          if (withPhysics) {
            this.physics.addStaticCylinder(
              chunkKey,
              wx,
              sample.height + 3.0 * scale,
              wz,
              3.2 * scale,
              Math.max(0.32, 0.42 * scale)
            );
          }
        }
      }
    }

    // 2. Alpine Boulders & Trail-Side Rocks (SOLID sphere colliders — NEVER pass through!)
    const rockAttempts = lod === 0 ? 52 : 16;
    for (let i = 0; i < rockAttempts; i++) {
      const wx = originX + rand() * CHUNK_SIZE;
      const wz = originZ + rand() * CHUNK_SIZE;
      const sample = this.terrain.sample(wx, wz);
      if (sample.height < 1.2 || sample.biome === 'dirt_trail') continue;

      const rq = this.roads.query(wx, wz);
      if (rq.sample && rq.distance < rq.halfWidth + 2.8) continue;
      const pad = this.roads.queryFlatPad(wx, wz);
      if (pad.blend > 0.15) continue;
      if (Math.hypot(wx + 24, wz - 14) < 18) continue;

      // Extra big dramatic boulders on rocky ridges & alpine slopes — deeply embedded so ZERO float!
      const ridgeBoost = sample.biome === 'rock_ridge' || sample.biome === 'alpine' ? 1.45 : 1.0;
      const s = (0.55 + rand() * 1.95) * ridgeBoost;
      const rockY = sample.height - 0.56 * s;

      dummy.position.set(wx, rockY, wz);
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      dummy.scale.set(s, s * 0.72, s * 0.92);
      dummy.updateMatrix();
      rockMatrices.push(dummy.matrix.clone());

      const rTone = 0.72 + rand() * 0.34;
      rockColors.push(new THREE.Color(rTone, rTone * 0.96, rTone * 0.90));

      if (withPhysics) {
        // Solid spherical collision matching embedded Icosahedron(1.42) boulder volume
        this.physics.addStaticSphere(chunkKey, wx, rockY + 0.16 * s, wz, 1.15 * s);
      }
    }

    // 2b. Dense Swaying Alpine Grass Tufts (1 draw call per LOD0 chunk — huge Strada-style ground richness!)
    if (lod === 0) {
      const grassAttempts = Math.floor(380 * this.vegetationScale);
      for (let i = 0; i < grassAttempts; i++) {
        const wx = originX + rand() * CHUNK_SIZE;
        const wz = originZ + rand() * CHUNK_SIZE;
        const sample = this.terrain.sample(wx, wz);
        if (
          sample.height < 1.6 ||
          sample.height > 105 ||
          sample.biome === 'dirt_trail' ||
          sample.biome === 'snow_peak'
        ) {
          continue;
        }
        const rq = this.roads.query(wx, wz);
        if (rq.sample && rq.distance < rq.halfWidth + 1.35) continue;
        const pad = this.roads.queryFlatPad(wx, wz);
        if (pad.blend > 0.25) continue;

        const gs = 0.75 + rand() * 0.95;
        dummy.position.set(wx, sample.height - 0.12, wz);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        dummy.scale.set(gs, gs * (0.75 + rand() * 0.55), gs);
        dummy.updateMatrix();
        grassMatrices.push(dummy.matrix.clone());

        const gt = 0.76 + rand() * 0.42;
        grassColors.push(new THREE.Color(gt * (0.95 + rand() * 0.12), gt, gt * 0.85));
      }
    }

    // 3. Minimal Rustic Streetlights (only along bridge & tunnel approaches) + Trail/Road Signs
    if (lod === 0) {
      const samples = this.roads.samples;
      for (let i = 0; i < samples.length; i += 8) {
        const s = samples[i];
        if (
          s.x < originX ||
          s.x >= originX + CHUNK_SIZE ||
          s.z < originZ ||
          s.z >= originZ + CHUNK_SIZE
        ) {
          continue;
        }
        if (s.kind === 'tunnel') continue;

        const yaw = Math.atan2(s.tx, s.tz);
        if (s.kind === 'bridge' || (s.kind === 'highway' && i % 24 === 0)) {
          const side = (i / 8) % 2 === 0 ? 1 : -1;
          const off = s.width * 0.5 + 1.45;
          const lx = s.x + s.rx * side * off;
          const lz = s.z + s.rz * side * off;
          dummy.position.set(lx, s.y, lz);
          dummy.rotation.set(0, yaw + (side === 1 ? Math.PI : 0), 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          lampMatrices.push(dummy.matrix.clone());

          if (withPhysics && s.kind !== 'bridge') {
            this.physics.addStaticCylinder(chunkKey, lx, s.y + 3.8, lz, 3.8, 0.22);
          }
        }

        if (i % 32 === 0 && s.kind !== 'bridge') {
          const off = s.width * 0.5 + 1.9;
          const sx = s.x + s.rx * off;
          const sz = s.z + s.rz * off;
          dummy.position.set(sx, s.y, sz);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          signMatrices.push(dummy.matrix.clone());

          if (withPhysics) {
            this.physics.addStaticCylinder(chunkKey, sx, s.y + 1.5, sz, 1.5, 0.16);
          }
        }
      }
    }

    const addInst = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      mats: THREE.Matrix4[],
      colors: THREE.Color[] | null,
      castShadow: boolean
    ) => {
      if (mats.length === 0) return;
      const inst = new THREE.InstancedMesh(geo, mat, mats.length);
      inst.castShadow = castShadow && lod === 0;
      inst.receiveShadow = true;
      for (let i = 0; i < mats.length; i++) {
        inst.setMatrixAt(i, mats[i]);
        if (colors) inst.setColorAt(i, colors[i]);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      group.add(inst);
    };

    addInst(a.pineTreeGeo, a.pineFoliageMat, pineMatrices, pineColors, true);
    addInst(a.pineTrunkGeo, a.trunkMat, pineMatrices, null, true);
    addInst(a.cypressGeo, a.cypressFoliageMat, cypressMatrices, cypressColors, true);
    addInst(a.rockGeo, a.rockMat, rockMatrices, rockColors, true);
    addInst(a.grassGeo, a.grassMat, grassMatrices, grassColors, false);
    addInst(a.lampPoleGeo, a.lampPoleMat, lampMatrices, null, false);
    addInst(a.lampHeadGeo, a.lampGlowMat, lampMatrices, null, false);
    addInst(a.signPostGeo, a.signMetalMat, signMatrices, null, false);
    addInst(a.signBoardGeo, a.signBoardMat, signMatrices, null, false);
  }

  private unloadChunk(key: string, chunk: LoadedChunk): void {
    this.root.remove(chunk.group);
    chunk.terrainMesh.geometry.dispose();
    chunk.group.traverse((obj) => {
      if (
        (obj as THREE.Mesh).isMesh &&
        obj !== chunk.terrainMesh &&
        !(obj as THREE.InstancedMesh).isInstancedMesh
      ) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });
    if (chunk.hasPhysics) {
      this.physics.removeColliderGroup(key);
    }
    this.chunks.delete(key);
  }

  dispose(): void {
    for (const [key, chunk] of this.chunks) {
      this.unloadChunk(key, chunk);
    }
    AssetManager.disposeObject3D(this.root, false, false);
  }
}
