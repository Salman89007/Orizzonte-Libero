import * as THREE from 'three';
import { RoadNetwork } from './RoadNetwork';
import { SurfaceType } from '../physics/VehiclePhysics';

export type BiomeType =
  | 'lake'
  | 'shore'
  | 'dirt_trail'
  | 'meadow'
  | 'forest'
  | 'rock_ridge'
  | 'alpine'
  | 'snow_peak';

export interface TerrainSample {
  height: number;
  biome: BiomeType;
  surface: SurfaceType;
  isBridgeCorridor: boolean;
  isTunnelCorridor: boolean;
}

/**
 * Pure Alpine / Mountain / Forest / Lakeside Off-Road Terrain Generator (4 km x 4 km).
 * Zero city blocks — natural rugged peaks, glacial lake basin, rocky ridges, pine forests,
 * and smooth carved dirt & gravel off-road trails.
 */
export class TerrainSystem {
  public readonly worldHalfSize = 2048;
  public readonly waterLevel = 0.0;
  private readonly roads: RoadNetwork;

  constructor(roads: RoadNetwork) {
    this.roads = roads;
  }

  private hash2(ix: number, iz: number): number {
    let n = ix * 374761393 + iz * 668265263;
    n = (n ^ (n >> 13)) * 1274126177;
    return ((n ^ (n >> 16)) >>> 0) / 4294967295;
  }

  private valueNoise(x: number, z: number): number {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = this.hash2(ix, iz);
    const b = this.hash2(ix + 1, iz);
    const c = this.hash2(ix, iz + 1);
    const d = this.hash2(ix + 1, iz + 1);
    return (a + (b - a) * ux) + (c - a + (a - b - c + d) * ux) * uz;
  }

  private fbm(x: number, z: number, octaves = 4): number {
    let value = 0;
    let amp = 0.5;
    let freq = 1.0;
    for (let i = 0; i < octaves; i++) {
      value += (this.valueNoise(x * freq, z * freq) * 2 - 1) * amp;
      freq *= 2.04;
      amp *= 0.48;
    }
    return value;
  }

  private ridgedFbm(x: number, z: number, octaves = 4): number {
    let value = 0;
    let amp = 0.55;
    let freq = 1.0;
    for (let i = 0; i < octaves; i++) {
      const n = 1.0 - Math.abs(this.valueNoise(x * freq, z * freq) * 2 - 1);
      value += n * n * amp;
      freq *= 2.08;
      amp *= 0.46;
    }
    return value;
  }

  private rawHeight(x: number, z: number): number {
    // 1. Lake Orizzonte glacial basin
    const lakeDx = (x + 560) / 480;
    const lakeDz = (z - 420) / 290;
    const lakeDist = Math.hypot(lakeDx, lakeDz);
    const lakeMask = THREE.MathUtils.smoothstep(lakeDist, 0.55, 1.35);

    // 2. Northern Dolomites Alpine Peaks (rising steeply up to 265m!)
    const northFactor = THREE.MathUtils.smoothstep(-z, 180, 1220);
    const mountainRidge = this.ridgedFbm(x * 0.00125 + 3.1, z * 0.00125 - 1.7, 5);
    const mountainH = northFactor * (58 + mountainRidge * 215);

    // Tall rock peak directly over Galleria Aquila tunnel
    const tunnelPeakDist = Math.hypot((x + 300) / 220, (z + 1115) / 170);
    const tunnelPeak = Math.max(0, 1 - tunnelPeakDist) * Math.max(0, 1 - tunnelPeakDist) * 86;

    // 3. Eastern Rocky Ridge & Foothills
    const eastRidge =
      THREE.MathUtils.smoothstep(x, 220, 960) *
      (18 + this.ridgedFbm(x * 0.0022, z * 0.0022, 4) * 32);

    // 4. Southern Rolling Off-Road Valley & Trails
    const southRolls =
      THREE.MathUtils.smoothstep(z, 200, 960) *
      (12 + this.fbm(x * 0.0020 + 7.2, z * 0.0020, 4) * 20);

    // 5. Natural perimeter mountain ring framing the entire horizon
    const edgeDist = Math.max(Math.abs(x), Math.abs(z));
    const rimFactor = THREE.MathUtils.smoothstep(edgeDist, 1400, 1980);
    const rimHeight = rimFactor * (95 + this.ridgedFbm(x * 0.0016, z * 0.0016, 3) * 135);

    // Subtle natural off-road micro-undulations (moguls & trail bumps)
    const microTerrain = this.fbm(x * 0.018, z * 0.018, 2) * 0.55;

    const baseTerrain =
      9.0 +
      this.fbm(x * 0.0017, z * 0.0017, 4) * 11 +
      mountainH +
      tunnelPeak +
      eastRidge +
      southRolls +
      rimHeight +
      microTerrain;

    return THREE.MathUtils.lerp(-11.0, baseTerrain, lakeMask);
  }

  sample(x: number, z: number): TerrainSample {
    let h = this.rawHeight(x, z);
    let surface: SurfaceType = 'grass';
    let onDirtTrail = false;

    const pad = this.roads.queryFlatPad(x, z);
    if (pad.blend > 0) {
      h = THREE.MathUtils.lerp(h, pad.elevation, pad.blend);
      if (pad.isGravel) surface = 'gravel';
    }

    const rq = this.roads.query(x, z);
    const isBridgeCorridor = rq.isBridge;
    const isTunnelCorridor = rq.isTunnel;

    if (rq.sample && !isBridgeCorridor && !isTunnelCorridor) {
      const roadHalf = rq.halfWidth + 1.2;
      const blendOuter = roadHalf + 22.0;
      if (rq.distance < blendOuter) {
        const t =
          rq.distance <= roadHalf
            ? 1.0
            : 1.0 - (rq.distance - roadHalf) / (blendOuter - roadHalf);
        const smooth = t * t * (3 - 2 * t);
        // Push terrain clearly BELOW the raised road/trail ribbon so coarse triangles NEVER poke through!
        const dirtRipple = rq.isPaved ? -0.26 : Math.sin(x * 0.35) * Math.cos(z * 0.35) * 0.04 - 0.16;
        h = THREE.MathUtils.lerp(h, rq.elevation + dirtRipple, smooth);

        if (rq.distance <= rq.halfWidth + 0.5) {
          surface = rq.isPaved ? 'asphalt' : 'dirt';
          onDirtTrail = !rq.isPaved;
        } else if (rq.distance <= rq.halfWidth + 3.2) {
          surface = 'gravel';
        }
      }
    } else if (isBridgeCorridor && rq.sample) {
      h = Math.min(h, -4.5);
    } else if (isTunnelCorridor && rq.sample) {
      h = Math.max(h, rq.elevation + 22.0);
    }

    let biome: BiomeType;
    if (h < this.waterLevel + 0.4) {
      biome = 'lake';
      if (surface !== 'asphalt') surface = 'dirt';
    } else if (onDirtTrail) {
      biome = 'dirt_trail';
    } else if (h < 3.2) {
      biome = 'shore';
      if (surface !== 'asphalt') surface = 'gravel';
    } else if (h > 142) {
      biome = 'snow_peak';
      if (surface !== 'asphalt') surface = 'gravel';
    } else if (h > 78) {
      biome = 'alpine';
      if (surface !== 'asphalt') surface = 'gravel';
    } else if (x > 420 && z > -240 && z < 300) {
      biome = 'rock_ridge';
      if (surface !== 'asphalt') surface = 'gravel';
    } else if (z > 240 && x > -220) {
      biome = 'meadow';
    } else {
      biome = 'forest';
    }

    return { height: h, biome, surface, isBridgeCorridor, isTunnelCorridor };
  }

  getHeight(x: number, z: number): number {
    const s = this.sample(x, z);
    if (s.isBridgeCorridor || s.isTunnelCorridor) {
      const rq = this.roads.query(x, z);
      if (rq.sample && rq.distance <= rq.halfWidth + 1.0) {
        return rq.elevation;
      }
    }
    return s.height;
  }

  getDriveableSurface = (x: number, z: number): { height: number; surface: SurfaceType } => {
    const rq = this.roads.query(x, z);
    if (rq.sample && rq.distance <= rq.halfWidth + 0.5) {
      // Match exact raised road ribbon yLift in RoadMeshBuilder (prevents bottom of tires sinking into asphalt!)
      const isBridgeOrTunnel = rq.isBridge || rq.isTunnel;
      const yLift = isBridgeOrTunnel ? 0.04 : 0.14;
      return { height: rq.elevation + yLift, surface: rq.isPaved ? 'asphalt' : 'dirt' };
    }
    const s = this.sample(x, z);
    return { height: s.height, surface: s.surface };
  };

  getVertexColor(x: number, z: number, height: number, slopeY: number, biome: BiomeType, out: THREE.Color): void {
    const micro = this.fbm(x * 0.022, z * 0.022, 2) * 0.045;
    if (biome === 'lake' || height < 0.2) {
      out.setRGB(0.24 + micro, 0.26 + micro, 0.24 + micro);
    } else if (biome === 'dirt_trail') {
      // Rich earthy Alpine dirt & gravel off-road track coloration
      out.setRGB(0.42 + micro, 0.36 + micro * 0.9, 0.27 + micro * 0.8);
    } else if (biome === 'shore') {
      out.setRGB(0.54 + micro, 0.52 + micro, 0.45 + micro);
    } else if (height > 144 && slopeY > 0.70) {
      out.setRGB(0.84 + micro, 0.86 + micro, 0.90 + micro);
    } else if (slopeY < 0.78 || height > 106 || biome === 'rock_ridge') {
      // Exposed rugged Dolomites limestone cliff face
      const rock = 0.42 + micro * 1.6;
      out.setRGB(rock, rock * 0.98, rock * 0.94);
    } else if (biome === 'meadow') {
      out.setRGB(0.41 + micro, 0.45 + micro, 0.28 + micro);
    } else if (biome === 'alpine') {
      out.setRGB(0.34 + micro, 0.40 + micro, 0.28 + micro);
    } else {
      // Deep pine forest floor (moss & fallen needles)
      out.setRGB(0.27 + micro, 0.34 + micro, 0.22 + micro);
    }
  }
}
