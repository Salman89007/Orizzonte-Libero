import * as THREE from 'three';

export type RoadKind = 'highway' | 'mountain' | 'dirt' | 'bridge' | 'tunnel';

export interface RoadSamplePoint {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  rx: number;
  rz: number;
  width: number;
  kind: RoadKind;
  roadId: string;
  distAlong: number;
}

export interface RoadDefinition {
  id: string;
  name: string;
  kind: RoadKind;
  width: number;
  closed: boolean;
  controlPoints: [number, number, number][];
  bridgeRanges?: [number, number][];
  tunnelRanges?: [number, number][];
}

export interface RoadQueryResult {
  distance: number;
  halfWidth: number;
  elevation: number;
  kind: RoadKind;
  isOnRoad: boolean;
  isPaved: boolean;
  isBridge: boolean;
  isTunnel: boolean;
  sample: RoadSamplePoint | null;
}

export interface LandmarkPoint {
  id: string;
  name: string;
  kind: 'fuel' | 'camp' | 'overlook' | 'bridge' | 'tunnel' | 'trailhead';
  x: number;
  y: number;
  z: number;
  yaw: number;
  radius: number;
}

export interface TrailCheckpoint {
  id: number;
  name: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

const CELL_SIZE = 32;

/**
 * Pure Alpine Off-Road & Mountain Wilderness Trail Network (4 km x 4 km) — ZERO city blocks!
 * Combines:
 *  - Strada Alpina Scenic Perimeter Road (with Ponte del Lago Viaduct Bridge & Galleria Aquila Rock Tunnel)
 *  - Passo delle Aquile Rugged Dirt/Gravel Mountain Summit Switchbacks (climbing to 124m Alpine peak)
 *  - Sentiero della Foresta Dense Pine Forest Mud & Rock Off-Road Trail
 *  - Riva del Lago Lakeside Gravel Beach Off-Road Track
 *  - Cresta Rocciosa Eastern Rocky Ridge Off-Road Trail
 */
export class RoadNetwork {
  public readonly roads: RoadDefinition[] = [];
  public readonly samples: RoadSamplePoint[] = [];
  public readonly roadSampleLists = new Map<string, RoadSamplePoint[]>();
  public readonly landmarks: LandmarkPoint[] = [];
  public readonly trailCheckpoints: TrailCheckpoint[] = [];

  private grid = new Map<number, RoadSamplePoint[]>();

  constructor() {
    this.defineNetwork();
    this.buildSamplesAndIndex();
    this.defineLandmarksAndCheckpoints();
  }

  private defineNetwork(): void {
    // 1. STRADA ALPINA SCENIC LOOP — Mountain tarmac & gravel highway around Lake Orizzonte,
    //    crossing Ponte del Lago Viaduct Bridge & piercing Galleria Aquila Rock Tunnel!
    this.roads.push({
      id: 'alpine_loop',
      name: 'Strada Alpina',
      kind: 'highway',
      width: 11.2,
      closed: true,
      controlPoints: [
        [-140, 7.2, 40],
        [0, 7.2, 40],
        [180, 8.2, 32],
        [360, 12.5, -10],
        [560, 21.0, -110],
        [740, 32.0, -280],
        [850, 44.0, -520],
        [780, 56.0, -800],
        [540, 66.0, -1040],
        [240, 72.0, -1160],
        [-120, 72.0, -1150],
        [-410, 70.0, -1080],
        [-640, 62.0, -940],
        [-860, 46.0, -720],
        [-1020, 32.0, -440],
        [-1080, 22.0, -140],
        [-1010, 18.5, 160],
        [-840, 18.0, 340],
        [-620, 18.0, 350],
        [-400, 14.0, 290],
        [-240, 8.2, 160],
      ],
      bridgeRanges: [[0.82, 0.915]],
      tunnelRanges: [[0.47, 0.55]],
    });

    // 2. PASSO DELLE AQUILE — Rugged Unpaved Alpine Dirt/Gravel Hairpin Summit Climb!
    this.roads.push({
      id: 'summit_trail',
      name: 'Passo delle Aquile Off-Road Climb',
      kind: 'dirt',
      width: 8.8,
      closed: false,
      controlPoints: [
        [540, 66.0, -1040],
        [440, 72.0, -860],
        [270, 82.0, -780],
        [160, 92.0, -890],
        [210, 102.0, -1020],
        [30, 114.0, -960],
        [-120, 124.0, -820], // Alpine Snow-Line Summit Overlook!
        [-290, 114.0, -720],
        [-430, 98.0, -820],
        [-560, 82.0, -700],
        [-700, 64.0, -640],
        [-860, 46.0, -720],
      ],
    });

    // 3. SENTIERO DELLA FORESTA — Winding Pine Forest Dirt & Rock Trail right from Basecamp!
    this.roads.push({
      id: 'forest_trail',
      name: 'Sentiero della Foresta',
      kind: 'dirt',
      width: 7.8,
      closed: false,
      controlPoints: [
        [0, 7.2, 40],
        [18, 9.5, -80],
        [-45, 16.0, -210],
        [65, 25.0, -350],
        [190, 34.0, -470],
        [110, 46.0, -610],
        [-40, 58.0, -690],
        [-120, 124.0, -820], // Direct brutal off-road ascent to the Summit!
      ],
    });

    // 4. CRESTA ROCCIOSA — Eastern Rocky Ridge & Valley Off-Road Loop
    this.roads.push({
      id: 'ridge_trail',
      name: 'Cresta Rocciosa Ridge Trail',
      kind: 'dirt',
      width: 8.2,
      closed: false,
      controlPoints: [
        [360, 12.5, -10],
        [490, 22.0, 120],
        [660, 34.0, 200],
        [840, 42.0, 90],
        [910, 38.0, -110],
        [740, 32.0, -280],
      ],
    });

    // 5. RIVA DEL LAGO — Southern Valley & Lakeside Gravel Trail
    this.roads.push({
      id: 'lakeshore_trail',
      name: 'Riva del Lago Trail',
      kind: 'dirt',
      width: 8.2,
      closed: false,
      controlPoints: [
        [180, 8.2, 32],
        [270, 11.5, 220],
        [420, 18.0, 440],
        [560, 24.0, 660],
        [320, 20.0, 840],
        [40, 14.0, 820],
        [-210, 10.5, 650],
        [-360, 13.0, 480],
        [-400, 14.0, 290],
      ],
    });
  }

  private buildSamplesAndIndex(): void {
    const tmpP = new THREE.Vector3();
    const tmpT = new THREE.Vector3();

    for (const def of this.roads) {
      const pts = def.controlPoints.map(([x, y, z]) => new THREE.Vector3(x, y, z));
      const curve = new THREE.CatmullRomCurve3(pts, def.closed, 'catmullrom', 0.45);
      const totalLen = curve.getLength();
      const stepDist = 4.0;
      const count = Math.max(24, Math.ceil(totalLen / stepDist));
      const list: RoadSamplePoint[] = [];

      for (let i = 0; i <= count; i++) {
        if (def.closed && i === count) break;
        const u = i / count;
        curve.getPointAt(u, tmpP);
        curve.getTangentAt(u, tmpT).normalize();

        const hLen = Math.hypot(tmpT.x, tmpT.z) || 1;
        const rx = -tmpT.z / hLen;
        const rz = tmpT.x / hLen;

        let kind: RoadKind = def.kind;
        if (def.bridgeRanges) {
          for (const [b0, b1] of def.bridgeRanges) {
            if (u >= b0 && u <= b1) {
              kind = 'bridge';
              break;
            }
          }
        }
        if (def.tunnelRanges) {
          for (const [t0, t1] of def.tunnelRanges) {
            if (u >= t0 && u <= t1) {
              kind = 'tunnel';
              break;
            }
          }
        }

        const sample: RoadSamplePoint = {
          x: tmpP.x,
          y: tmpP.y,
          z: tmpP.z,
          tx: tmpT.x,
          ty: tmpT.y,
          tz: tmpT.z,
          rx,
          rz,
          width: def.width,
          kind,
          roadId: def.id,
          distAlong: u * totalLen,
        };

        list.push(sample);
        this.samples.push(sample);

        const margin = def.width * 0.5 + 22;
        const minCx = Math.floor((sample.x - margin) / CELL_SIZE);
        const maxCx = Math.floor((sample.x + margin) / CELL_SIZE);
        const minCz = Math.floor((sample.z - margin) / CELL_SIZE);
        const maxCz = Math.floor((sample.z + margin) / CELL_SIZE);
        for (let cx = minCx; cx <= maxCx; cx++) {
          for (let cz = minCz; cz <= maxCz; cz++) {
            const key = this.hashCell(cx, cz);
            let bucket = this.grid.get(key);
            if (!bucket) {
              bucket = [];
              this.grid.set(key, bucket);
            }
            bucket.push(sample);
          }
        }
      }
      this.roadSampleLists.set(def.id, list);
    }
  }

  private defineLandmarksAndCheckpoints(): void {
    this.landmarks.push(
      {
        id: 'basecamp_spawn',
        name: 'Orizzonte Alpine Basecamp',
        kind: 'camp',
        x: 0,
        y: 7.2,
        z: 40,
        yaw: -Math.PI * 0.5,
        radius: 28,
      },
      {
        id: 'fuel_basecamp',
        name: 'Basecamp Fuel & Trail Outpost',
        kind: 'fuel',
        x: 115,
        y: 7.8,
        z: 16,
        yaw: 0,
        radius: 22,
      },
      {
        id: 'forest_trailhead',
        name: 'Forest Off-Road Trailhead',
        kind: 'trailhead',
        x: 18,
        y: 9.5,
        z: -80,
        yaw: 0.2,
        radius: 24,
      },
      {
        id: 'alpine_overlook',
        name: 'Passo delle Aquile Summit (124m)',
        kind: 'fuel',
        x: -120,
        y: 124.0,
        z: -820,
        yaw: 0.5,
        radius: 26,
      },
      {
        id: 'viaduct_bridge',
        name: 'Ponte del Lago Viaduct',
        kind: 'bridge',
        x: -690,
        y: 18.0,
        z: 350,
        yaw: 0,
        radius: 140,
      },
      {
        id: 'alpine_tunnel',
        name: 'Galleria Aquila Rock Tunnel',
        kind: 'tunnel',
        x: -290,
        y: 71.0,
        z: -1115,
        yaw: 0,
        radius: 110,
      },
      {
        id: 'ridge_lookout',
        name: 'Cresta Rocciosa Ridge',
        kind: 'overlook',
        x: 840,
        y: 42.0,
        z: 90,
        yaw: 0,
        radius: 40,
      }
    );

    // Playable Off-Road Trail Hillclimb Checkpoints leading from Basecamp -> Forest Trail -> Alpine Summit!
    this.trailCheckpoints.push(
      { id: 1, name: 'Forest Trail Gate', x: 18, y: 9.5, z: -80, radius: 13 },
      { id: 2, name: 'Pine Clearing Climb', x: -45, y: 16.0, z: -210, radius: 13 },
      { id: 3, name: 'Boulder Switchback', x: 190, y: 34.0, z: -470, radius: 14 },
      { id: 4, name: 'Timberline Ridge', x: 110, y: 46.0, z: -610, radius: 14 },
      { id: 5, name: 'Eagle Pass Approach', x: -40, y: 58.0, z: -690, radius: 14 },
      { id: 6, name: 'Passo delle Aquile Summit', x: -120, y: 124.0, z: -820, radius: 18 }
    );
  }

  private hashCell(cx: number, cz: number): number {
    return ((cx + 4096) << 14) | (cz + 4096);
  }

  query(x: number, z: number): RoadQueryResult {
    const cx = Math.floor(x / CELL_SIZE);
    const cz = Math.floor(z / CELL_SIZE);
    const bucket = this.grid.get(this.hashCell(cx, cz));

    let bestDistSq = 1e9;
    let bestSample: RoadSamplePoint | null = null;

    if (bucket) {
      for (let i = 0; i < bucket.length; i++) {
        const s = bucket[i];
        const dx = x - s.x;
        const dz = z - s.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestSample = s;
        }
      }
    }

    if (!bestSample) {
      return {
        distance: 9999,
        halfWidth: 0,
        elevation: 0,
        kind: 'dirt',
        isOnRoad: false,
        isPaved: false,
        isBridge: false,
        isTunnel: false,
        sample: null,
      };
    }

    const dist = Math.sqrt(bestDistSq);
    const halfW = bestSample.width * 0.5;
    const isPaved = bestSample.kind !== 'dirt';
    return {
      distance: dist,
      halfWidth: halfW,
      elevation: bestSample.y,
      kind: bestSample.kind,
      isOnRoad: dist <= halfW + 0.65,
      isPaved,
      isBridge: bestSample.kind === 'bridge' && dist <= halfW + 2.5,
      isTunnel: bestSample.kind === 'tunnel' && dist <= halfW + 3.5,
      sample: bestSample,
    };
  }

  queryFlatPad(x: number, z: number): { inside: boolean; blend: number; elevation: number; isGravel: boolean } {
    const pads = [
      { cx: 115, cz: 16, rx: 28, rz: 18, y: 7.6, gravel: true },   // Basecamp Fuel Outpost
      { cx: -120, cz: -820, rx: 28, rz: 24, y: 124.0, gravel: true }, // Summit Overlook
    ];
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      const nx = Math.abs(x - p.cx) / p.rx;
      const nz = Math.abs(z - p.cz) / p.rz;
      const d = Math.max(nx, nz);
      if (d <= 1.38) {
        const blend = d <= 1.0 ? 1.0 : 1.0 - (d - 1.0) / 0.38;
        const smooth = blend * blend * (3 - 2 * blend);
        return {
          inside: d <= 1.0,
          blend: smooth,
          elevation: p.y,
          isGravel: p.gravel && d <= 0.96,
        };
      }
    }
    return { inside: false, blend: 0, elevation: 0, isGravel: false };
  }
}
