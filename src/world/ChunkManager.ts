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
 * Spatial grid streaming system for the 4km x 4km open world.
 * Dynamically streams terrain meshes (with LOD), Rapier terrain colliders (only near player!),
 * instanced forests, rocks, buildings, streetlights and road signs, and disposes out-of-range GPU memory.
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
    const changed = this.chunkRadius !== radius || Math.abs(this.vegetationScale - vegetationScale) > 0.05;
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
   * Synchronously ensures the immediate 3x3 chunks around spawn exist before first physics frame.
   */
  preloadAround(x: number, z: number): void {
    const pcx = Math.floor(x / CHUNK_SIZE);
    const pcz = Math.floor(z / CHUNK_SIZE);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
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

    // 1. Unload chunks outside radius + 1 hysteresis
    for (const [key, chunk] of this.chunks) {
      const dist = Math.max(Math.abs(chunk.cx - pcx), Math.abs(chunk.cz - pcz));
      if (dist > r + 1) {
        this.unloadChunk(key, chunk);
      } else {
        // Dynamically detach distant physics colliders (> 1 chunk away) to keep Rapier blazingly fast!
        const shouldHavePhysics = dist <= 1;
        if (chunk.hasPhysics && !shouldHavePhysics) {
          this.physics.removeColliderGroup(chunk.key);
          chunk.hasPhysics = false;
        }
      }
    }

    // 2. Stream in missing or upgraded chunks (budget max 2 chunks per frame for zero-stutter driving!)
    let builtThisFrame = 0;
    for (let ring = 0; ring <= r && builtThisFrame < 2; ring++) {
      for (let dx = -ring; dx <= ring && builtThisFrame < 2; dx++) {
        for (let dz = -ring; dz <= ring && builtThisFrame < 2; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
          const cx = pcx + dx;
          const cz = pcz + dz;
          if (cx < minWorldChunk || cx > maxWorldChunk || cz < minWorldChunk || cz > maxWorldChunk) continue;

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

        uvs[vIdx * 2] = wx / 128;
        uvs[vIdx * 2 + 1] = wz / 128;
        vIdx++;
      }
    }

    // Compute approximate vertex slope & biome colors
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
      this.physics.addChunkTrimesh(key, positions, indices, 0.88);
    }

    // Populate chunk props (instanced pine/cypress forests, boulders, streetlights, signs, urban & villa buildings)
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
    const rand = this.seededRand(cx * 73856093 ^ cz * 19349663);
    const a = this.props.assets;

    const pineMatrices: THREE.Matrix4[] = [];
    const cypressMatrices: THREE.Matrix4[] = [];
    const rockMatrices: THREE.Matrix4[] = [];
    const lampMatrices: THREE.Matrix4[] = [];
    const signMatrices: THREE.Matrix4[] = [];

    const dummy = new THREE.Object3D();

    // 1. Vegetation & Boulders (InstancedMesh — hundreds of trees in 2 draw calls!)
    const baseTreeAttempts = Math.floor((lod === 0 ? 115 : 58) * this.vegetationScale);
    for (let i = 0; i < baseTreeAttempts; i++) {
      const wx = originX + rand() * CHUNK_SIZE;
      const wz = originZ + rand() * CHUNK_SIZE;
      const sample = this.terrain.sample(wx, wz);

      if (sample.height < 2.2 || sample.height > 142) continue;

      const rq = this.roads.query(wx, wz);
      if (rq.sample && rq.distance < rq.halfWidth + 5.5) continue;
      const pad = this.roads.queryFlatPad(wx, wz);
      if (pad.blend > 0.15) continue;

      if (sample.biome === 'urban') continue;

      const scale = 0.72 + rand() * 0.65;
      dummy.position.set(wx, sample.height - 0.15, wz);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(scale, scale * (0.88 + rand() * 0.3), scale);
      dummy.updateMatrix();

      if (sample.biome === 'residential' || sample.biome === 'countryside') {
        if (rand() < 0.62) {
          cypressMatrices.push(dummy.matrix.clone());
        } else {
          pineMatrices.push(dummy.matrix.clone());
        }
      } else if (sample.biome === 'forest' || sample.biome === 'alpine') {
        if (sample.height < 126) {
          pineMatrices.push(dummy.matrix.clone());
        } else if (rand() < 0.35) {
          rockMatrices.push(dummy.matrix.clone());
        }
      }
    }

    // Alpine rocks & roadside boulders
    const rockAttempts = lod === 0 ? 28 : 10;
    for (let i = 0; i < rockAttempts; i++) {
      const wx = originX + rand() * CHUNK_SIZE;
      const wz = originZ + rand() * CHUNK_SIZE;
      const sample = this.terrain.sample(wx, wz);
      if (sample.height < 1.5 || sample.biome === 'urban') continue;
      const rq = this.roads.query(wx, wz);
      if (rq.sample && rq.distance < rq.halfWidth + 4.0) continue;

      const s = 0.6 + rand() * 2.1;
      dummy.position.set(wx, sample.height - 0.25, wz);
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      dummy.scale.set(s, s * 0.72, s * 0.9);
      dummy.updateMatrix();
      rockMatrices.push(dummy.matrix.clone());
    }

    // 2. Streetlights & Road Signs along roads inside this chunk (LOD0 near chunks)
    if (lod === 0) {
      const samples = this.roads.samples;
      for (let i = 0; i < samples.length; i += 8) {
        const s = samples[i];
        if (s.x < originX || s.x >= originX + CHUNK_SIZE || s.z < originZ || s.z >= originZ + CHUNK_SIZE) {
          continue;
        }
        if (s.kind === 'tunnel') continue;

        const yaw = Math.atan2(s.tx, s.tz);
        if (s.kind === 'urban' || s.kind === 'residential' || s.kind === 'bridge' || i % 16 === 0) {
          const side = (i / 8) % 2 === 0 ? 1 : -1;
          const off = s.width * 0.5 + 1.35;
          dummy.position.set(s.x + s.rx * side * off, s.y, s.z + s.rz * side * off);
          dummy.rotation.set(0, yaw + (side === 1 ? Math.PI : 0), 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          lampMatrices.push(dummy.matrix.clone());
        }

        if (i % 32 === 0 && s.kind !== 'bridge') {
          const off = s.width * 0.5 + 1.85;
          dummy.position.set(s.x + s.rx * off, s.y, s.z + s.rz * off);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          signMatrices.push(dummy.matrix.clone());
        }
      }
    }

    // 3. Urban Buildings (Centro Orizzonte) & Hillside Residential Villas
    const buildingAttempts = lod === 0 ? 22 : 14;
    const placedBuildings: { x: number; z: number; r: number }[] = [];
    for (let i = 0; i < buildingAttempts; i++) {
      const wx = originX + 16 + rand() * (CHUNK_SIZE - 32);
      const wz = originZ + 16 + rand() * (CHUNK_SIZE - 32);
      const sample = this.terrain.sample(wx, wz);
      if (sample.biome !== 'urban' && sample.biome !== 'residential') continue;
      if (sample.height < 4.5) continue;

      const rq = this.roads.query(wx, wz);
      if (!rq.sample) continue;
      // Keep buildings nicely aligned facing nearby roads, never blocking pavement!
      const minClear = sample.biome === 'urban' ? rq.halfWidth + 11.5 : rq.halfWidth + 13.0;
      const maxDist = sample.biome === 'urban' ? 52 : 68;
      if (rq.distance < minClear || rq.distance > maxDist) continue;

      // Avoid fuel station & parking pads
      const pad = this.roads.queryFlatPad(wx, wz);
      if (pad.isAsphalt) continue;

      const isUrban = sample.biome === 'urban';
      const bw = isUrban ? 12 + rand() * 10 : 10 + rand() * 6;
      const bd = isUrban ? 10 + rand() * 8 : 9 + rand() * 5;
      const bh = isUrban ? 10 + rand() * 15 : 5.8 + rand() * 3.8;
      const radius = Math.hypot(bw, bd) * 0.58;

      let overlaps = false;
      for (const prev of placedBuildings) {
        if (Math.hypot(wx - prev.x, wz - prev.z) < radius + prev.r + 4.5) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;
      placedBuildings.push({ x: wx, z: wz, r: radius });

      const roadYaw = Math.atan2(rq.sample.tx, rq.sample.tz);
      const bMesh = this.props.buildDetailedBuilding(
        isUrban ? 'town' : 'villa',
        wx,
        sample.height,
        wz,
        bw,
        bh,
        bd,
        roadYaw,
        Math.floor(rand() * 10),
        this.physics,
        withPhysics ? chunkKey : '__noop__'
      );
      if (!withPhysics) {
        this.physics.removeColliderGroup('__noop__');
      }
      group.add(bMesh);
    }

    // Emit instanced meshes for zero draw-call explosion!
    const addInst = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      mats: THREE.Matrix4[],
      castShadow: boolean
    ) => {
      if (mats.length === 0) return;
      const inst = new THREE.InstancedMesh(geo, mat, mats.length);
      inst.castShadow = castShadow && lod === 0;
      inst.receiveShadow = true;
      for (let i = 0; i < mats.length; i++) {
        inst.setMatrixAt(i, mats[i]);
      }
      inst.instanceMatrix.needsUpdate = true;
      group.add(inst);
    };

    addInst(a.pineTreeGeo, a.pineFoliageMat, pineMatrices, true);
    addInst(a.pineTrunkGeo, a.trunkMat, pineMatrices, false);
    addInst(a.cypressGeo, a.cypressFoliageMat, cypressMatrices, true);
    addInst(a.rockGeo, a.rockMat, rockMatrices, false);
    addInst(a.lampPoleGeo, a.lampPoleMat, lampMatrices, false);
    addInst(a.lampHeadGeo, a.lampGlowMat, lampMatrices, false);
    addInst(a.signPostGeo, a.signMetalMat, signMatrices, false);
    addInst(a.signBoardGeo, a.signBoardMat, signMatrices, false);
  }

  private unloadChunk(key: string, chunk: LoadedChunk): void {
    this.root.remove(chunk.group);
    chunk.terrainMesh.geometry.dispose();
    // Dispose non-shared building geometries while preserving shared prop geometries/materials
    chunk.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj !== chunk.terrainMesh && !(obj as THREE.InstancedMesh).isInstancedMesh) {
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
