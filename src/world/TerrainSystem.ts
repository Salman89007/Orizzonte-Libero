import * as THREE from 'three';
import { RoadNetwork } from './RoadNetwork';
import { SurfaceType } from '../physics/VehiclePhysics';

export type BiomeType =
  | 'lake'
  | 'shore'
  | 'urban'
  | 'residential'
  | 'countryside'
  | 'forest'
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
 * Deterministic multi-biome Alpine-Mediterranean open-world terrain generator (4km x 4km).
 * Seamlessly integrates analytical noise mountains, Lake Orizzonte basin, flat town & parking pads,
 * and smooth road-embankment carving using RoadNetwork.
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

  /**
   * Computes raw natural topography before road & urban pad grading.
   */
  private rawHeight(x: number, z: number): number {
    // 1. Lake Orizzonte basin centered around (-580, 420)
    const lakeDx = (x + 560) / 480;
    const lakeDz = (z - 420) / 290;
    const lakeDist = Math.hypot(lakeDx, lakeDz);
    const lakeMask = THREE.MathUtils.smoothstep(lakeDist, 0.55, 1.35);

    // 2. Northern Alpine Mountain Range (z < -350 rises dramatically into Dolomite-like ridges up to 245m)
    const northFactor = THREE.MathUtils.smoothstep(-z, 260, 1280);
    const mountainRidge = this.ridgedFbm(x * 0.00115 + 3.1, z * 0.00115 - 1.7, 4);
    const mountainH = northFactor * (55 + mountainRidge * 205);

    // Extra mountain spine directly above Galleria Aquila tunnel (-300, -1115) so the tunnel genuinely pierces a peak!
    const tunnelPeakDist = Math.hypot((x + 300) / 220, (z + 1115) / 170);
    const tunnelPeak = Math.max(0, 1 - tunnelPeakDist) * Math.max(0, 1 - tunnelPeakDist) * 82;

    // 3. Eastern Residential Hills (Collina Residenziale around x = 750, z = 0)
    const eastHills =
      THREE.MathUtils.smoothstep(x, 260, 960) *
      (16 + this.fbm(x * 0.0022, z * 0.0022, 3) * 18);

    // 4. Southern Val Verde rolling countryside
    const southRolls =
      THREE.MathUtils.smoothstep(z, 220, 980) *
      (12 + this.fbm(x * 0.0018 + 7.2, z * 0.0018, 3) * 16);

    // 5. Perimeter mountain ring near map borders (> 1500m) for natural horizon framing
    const edgeDist = Math.max(Math.abs(x), Math.abs(z));
    const rimFactor = THREE.MathUtils.smoothstep(edgeDist, 1420, 1980);
    const rimHeight = rimFactor * (90 + this.ridgedFbm(x * 0.0016, z * 0.0016, 3) * 130);

    // Base rolling elevation
    const baseTerrain = 8.5 + this.fbm(x * 0.0016, z * 0.0016, 4) * 10 + mountainH + tunnelPeak + eastHills + southRolls + rimHeight;

    // Carve lake basin below water level (y = -11m deep)
    const h = THREE.MathUtils.lerp(-11.0, baseTerrain, lakeMask);
    return h;
  }

  sample(x: number, z: number): TerrainSample {
    let h = this.rawHeight(x, z);
    let surface: SurfaceType = 'grass';

    // Apply flat urban / fuel station / parking pads first
    const pad = this.roads.queryFlatPad(x, z);
    if (pad.blend > 0) {
      h = THREE.MathUtils.lerp(h, pad.elevation, pad.blend);
      if (pad.isAsphalt) surface = 'asphalt';
    }

    // Apply smooth road embankment blending
    const rq = this.roads.query(x, z);
    const isBridgeCorridor = rq.isBridge;
    const isTunnelCorridor = rq.isTunnel;

    if (rq.sample && !isBridgeCorridor && !isTunnelCorridor) {
      const roadHalf = rq.halfWidth + 1.2;
      const blendOuter = roadHalf + 14.0;
      if (rq.distance < blendOuter) {
        const t =
          rq.distance <= roadHalf
            ? 1.0
            : 1.0 - (rq.distance - roadHalf) / (blendOuter - roadHalf);
        const smooth = t * t * (3 - 2 * t);
        // Slightly depress terrain (-0.04m) under asphalt ribbon to prevent z-fighting completely
        const targetY = rq.elevation - 0.04;
        h = THREE.MathUtils.lerp(h, targetY, smooth);
        if (rq.distance <= rq.halfWidth + 0.5) {
          surface = 'asphalt';
        } else if (rq.distance <= rq.halfWidth + 2.6) {
          surface = 'gravel';
        }
      }
    } else if (isBridgeCorridor && rq.sample) {
      // Keep water basin cleanly below bridge deck
      h = Math.min(h, -4.5);
    } else if (isTunnelCorridor && rq.sample) {
      // Ensure mountain terrain arches cleanly OVER the tunnel vault (+18m above tunnel floor)
      h = Math.max(h, rq.elevation + 22.0);
    }

    // Determine natural biome for vertex shading, vegetation distribution & surface physics
    let biome: BiomeType;
    if (h < this.waterLevel + 0.4) {
      biome = 'lake';
      if (surface !== 'asphalt') surface = 'dirt';
    } else if (h < 3.0) {
      biome = 'shore';
      if (surface !== 'asphalt') surface = 'gravel';
    } else if (h > 152) {
      biome = 'snow_peak';
      if (surface !== 'asphalt') surface = 'gravel';
    } else if (h > 82) {
      biome = 'alpine';
      if (surface !== 'asphalt') surface = 'gravel';
    } else if (x > -140 && x < 310 && z > -280 && z < 110) {
      biome = 'urban';
    } else if (x > 460 && x < 1040 && z > -280 && z < 260) {
      biome = 'residential';
    } else if (z > 240 && x > -250) {
      biome = 'countryside';
    } else {
      biome = 'forest';
    }

    return { height: h, biome, surface, isBridgeCorridor, isTunnelCorridor };
  }

  getHeight(x: number, z: number): number {
    const s = this.sample(x, z);
    // If querying driveable surface height over a bridge or inside a tunnel, check road elevation
    if (s.isBridgeCorridor || s.isTunnelCorridor) {
      const rq = this.roads.query(x, z);
      if (rq.sample && rq.distance <= rq.halfWidth + 1.0) {
        return rq.elevation;
      }
    }
    return s.height;
  }

  /**
   * Returns driveable height & surface type for vehicle physics & camera clearance.
   */
  getDriveableSurface = (x: number, z: number): { height: number; surface: SurfaceType } => {
    const rq = this.roads.query(x, z);
    if (rq.sample && rq.distance <= rq.halfWidth + 0.5) {
      return { height: rq.elevation, surface: 'asphalt' };
    }
    const s = this.sample(x, z);
    return { height: s.height, surface: s.surface };
  };

  /**
   * Computes natural Mediterranean-Alpine vertex color from elevation, slope & biome
   * (deliberately muted, photorealistic palette — never oversaturated).
   */
  getVertexColor(x: number, z: number, height: number, slopeY: number, biome: BiomeType, out: THREE.Color): void {
    const micro = this.fbm(x * 0.015, z * 0.015, 2) * 0.04;
    if (biome === 'lake' || height < 0.2) {
      out.setRGB(0.26 + micro, 0.28 + micro, 0.26 + micro);
    } else if (biome === 'shore') {
      out.setRGB(0.56 + micro, 0.54 + micro, 0.47 + micro);
    } else if (height > 158 && slopeY > 0.72) {
      // Alpine summit snow
      out.setRGB(0.84 + micro, 0.86 + micro, 0.89 + micro);
    } else if (slopeY < 0.76 || height > 118) {
      // Exposed Alpine limestone rock cliff
      const rock = 0.44 + micro * 1.4;
      out.setRGB(rock, rock * 0.99, rock * 0.96);
    } else if (biome === 'urban') {
      out.setRGB(0.42 + micro, 0.45 + micro, 0.36 + micro);
    } else if (biome === 'residential') {
      out.setRGB(0.36 + micro, 0.44 + micro, 0.28 + micro);
    } else if (biome === 'countryside') {
      // Sun-warmed Italian valley olive/meadow tones
      out.setRGB(0.45 + micro, 0.48 + micro, 0.30 + micro);
    } else if (biome === 'alpine') {
      out.setRGB(0.35 + micro, 0.41 + micro, 0.29 + micro);
    } else {
      // Deep pine forest floor
      out.setRGB(0.28 + micro, 0.36 + micro, 0.23 + micro);
    }
  }
}
