import * as THREE from 'three';
import { RoadNetwork, LandmarkPoint } from './RoadNetwork';
import { TerrainSystem } from './TerrainSystem';
import { RoadMeshBuilder } from './RoadMeshBuilder';
import { ChunkManager } from './ChunkManager';
import { WorldPropFactory } from './WorldProps';
import { TrailChallenge } from './TrailChallenge';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { PhysicsManager } from '../physics/PhysicsManager';
import { AssetManager } from '../core/AssetManager';

export class WorldManager {
  public readonly roads: RoadNetwork;
  public readonly terrain: TerrainSystem;
  public readonly chunks: ChunkManager;
  public readonly props: WorldPropFactory;
  public readonly trail: TrailChallenge;
  public readonly root = new THREE.Group();

  private roadBuilder: RoadMeshBuilder;
  private waterMesh: THREE.Mesh;
  private fuelStations: LandmarkPoint[] = [];
  private lastFocusPos = new THREE.Vector3(0, 7.2, 40);

  constructor(
    scene: THREE.Scene,
    materials: MaterialLibrary,
    physics: PhysicsManager,
    assetManager: AssetManager
  ) {
    this.root.name = 'OrizzonteLiberoWorld';
    this.roads = new RoadNetwork();
    this.terrain = new TerrainSystem(this.roads);
    this.props = new WorldPropFactory();
    this.roadBuilder = new RoadMeshBuilder();
    this.chunks = new ChunkManager(this.terrain, this.roads, materials, physics, this.props);

    // 1. Build pure Alpine roads, dirt off-road trails, Ponte del Lago viaduct & Galleria Aquila tunnel
    const roadGroup = this.roadBuilder.buildAll(this.roads, materials, physics);
    this.root.add(roadGroup);

    // 2. Build Lake Orizzonte glacial water plane
    const waterGeo = new THREE.PlaneGeometry(1800, 1400, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMesh = new THREE.Mesh(waterGeo, materials.waterMaterial);
    this.waterMesh.position.set(-560, this.terrain.waterLevel, 420);
    this.waterMesh.receiveShadow = true;
    this.root.add(this.waterMesh);

    // 3. Build rugged Alpine Timber Outposts (Fuel Stations) & Basecamp Lodge
    for (const lm of this.roads.landmarks) {
      if (lm.kind === 'fuel') {
        this.fuelStations.push(lm);
        const station = this.props.buildFuelStation(
          lm.x,
          lm.y,
          lm.z,
          lm.yaw,
          physics,
          `landmark_${lm.id}`
        );
        this.root.add(station);
      }
    }

    const basecampLodge = this.props.buildBasecampLodge(
      -24,
      7.2,
      14,
      0.18,
      physics,
      'landmark_basecamp_lodge'
    );
    this.root.add(basecampLodge);

    // Trailhead wooden archway leading off Basecamp right onto Sentiero della Foresta!
    const arch = this.props.buildTrailheadArch(
      6,
      7.5,
      -4,
      0.18,
      physics,
      'landmark_trailhead_arch'
    );
    this.root.add(arch);

    // 4. Playable Alpine Summit Hillclimb checkpoint gates
    this.trail = new TrailChallenge(scene, this.roads.trailCheckpoints);

    // 5. Add streamed chunk root
    this.root.add(this.chunks.root);
    scene.add(this.root);

    // Preload immediate spawn chunks synchronously so vehicle lands cleanly on frame 1
    const spawn = this.getSpawnPoint();
    this.lastFocusPos.copy(spawn.position);
    this.chunks.preloadAround(spawn.position.x, spawn.position.z);

    // Upgrade foliage meshes with Colab Blender GLBs asynchronously without disrupting active driving
    void this.props.loadColabWorldGLBs(assetManager).then(() => {
      this.chunks.reloadAllChunks();
      this.chunks.preloadAround(this.lastFocusPos.x, this.lastFocusPos.z);
    });
  }

  getSpawnPoint(): { position: THREE.Vector3; yaw: number } {
    const lm = this.roads.landmarks[0];
    return {
      position: new THREE.Vector3(lm.x, lm.y + 0.08, lm.z),
      yaw: lm.yaw,
    };
  }

  getNearestRoadResetPoint(x: number, z: number): { position: THREE.Vector3; yaw: number } {
    const rq = this.roads.query(x, z);
    if (rq.sample && rq.distance < 180) {
      const yaw = Math.atan2(-rq.sample.tx, -rq.sample.tz);
      return {
        position: new THREE.Vector3(rq.sample.x, rq.sample.y + 0.12, rq.sample.z),
        yaw,
      };
    }
    return this.getSpawnPoint();
  }

  checkFuelStationZone(pos: THREE.Vector3): LandmarkPoint | null {
    for (let i = 0; i < this.fuelStations.length; i++) {
      const fs = this.fuelStations[i];
      const dx = pos.x - fs.x;
      const dz = pos.z - fs.z;
      if (dx * dx + dz * dz < 16 * 16) {
        return fs;
      }
    }
    return null;
  }

  setNightMode(isNight: boolean): void {
    this.props.setNightMode(isNight);
  }

  update(playerPos: THREE.Vector3): void {
    this.lastFocusPos.copy(playerPos);
    this.chunks.update(playerPos);
  }

  dispose(): void {
    this.trail.dispose();
    this.chunks.dispose();
    this.waterMesh.geometry.dispose();
  }
}
