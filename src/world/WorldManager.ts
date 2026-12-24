import * as THREE from 'three';
import { RoadNetwork, LandmarkPoint } from './RoadNetwork';
import { TerrainSystem } from './TerrainSystem';
import { RoadMeshBuilder } from './RoadMeshBuilder';
import { ChunkManager } from './ChunkManager';
import { WorldPropFactory } from './WorldProps';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { PhysicsManager } from '../physics/PhysicsManager';
import { AssetManager } from '../core/AssetManager';

export class WorldManager {
  public readonly roads: RoadNetwork;
  public readonly terrain: TerrainSystem;
  public readonly chunks: ChunkManager;
  public readonly props: WorldPropFactory;
  public readonly root = new THREE.Group();

  private roadBuilder: RoadMeshBuilder;
  private waterMesh: THREE.Mesh;
  private fuelStations: LandmarkPoint[] = [];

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

    // 1. Build entire connected road network, Ponte del Lago Viaduct Bridge & Galleria Aquila Tunnel
    const roadGroup = this.roadBuilder.buildAll(this.roads, materials, physics);
    this.root.add(roadGroup);

    // 2. Build Lake Orizzonte water plane
    const waterGeo = new THREE.PlaneGeometry(1800, 1400, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMesh = new THREE.Mesh(waterGeo, materials.waterMaterial);
    this.waterMesh.position.set(-560, this.terrain.waterLevel, 420);
    this.waterMesh.receiveShadow = true;
    this.root.add(this.waterMesh);

    // 3. Build permanent Hero Landmarks (Fuel Stations & Orizzonte Luxury Auto Showroom)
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

    // Luxury waterfront glass boutique showroom overlooking spawn promenade
    const showroomBuilding = this.props.buildDetailedBuilding(
      'showroom',
      -26,
      7.2,
      12,
      26,
      8.5,
      14,
      0,
      0,
      physics,
      'landmark_showroom_bldg'
    );
    this.root.add(showroomBuilding);

    // 4. Add streamed chunk root
    this.root.add(this.chunks.root);
    scene.add(this.root);

    // Load Colab-generated Blender world GLBs, then refresh chunks to swap in sculpted foliage/villas
    const spawn = this.getSpawnPoint();
    this.chunks.preloadAround(spawn.position.x, spawn.position.z);
    void this.props.loadColabWorldGLBs(assetManager).then(() => {
      this.chunks.reloadAllChunks();
      this.chunks.preloadAround(spawn.position.x, spawn.position.z);
    });
  }

  getSpawnPoint(): { position: THREE.Vector3; yaw: number } {
    const lm = this.roads.landmarks[0];
    return {
      position: new THREE.Vector3(lm.x, lm.y + 0.35, lm.z),
      yaw: lm.yaw,
    };
  }

  /**
   * Finds the nearest smooth road surface point for pressing R (Reset Vehicle).
   */
  getNearestRoadResetPoint(x: number, z: number): { position: THREE.Vector3; yaw: number } {
    const rq = this.roads.query(x, z);
    if (rq.sample && rq.distance < 180) {
      const yaw = Math.atan2(-rq.sample.tx, -rq.sample.tz);
      return {
        position: new THREE.Vector3(rq.sample.x, rq.sample.y + 0.55, rq.sample.z),
        yaw,
      };
    }
    return this.getSpawnPoint();
  }

  /**
   * Returns landmark if player is currently parked inside a Fuel Station refuel bay.
   */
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
    this.chunks.update(playerPos);
  }

  dispose(): void {
    this.chunks.dispose();
    this.waterMesh.geometry.dispose();
  }
}
