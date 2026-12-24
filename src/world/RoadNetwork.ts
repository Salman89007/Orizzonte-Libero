import * as THREE from 'three';

export type RoadKind = 'highway' | 'mountain' | 'urban' | 'residential' | 'bridge' | 'tunnel' | 'parking';

export interface RoadSamplePoint {
  x: number;
  y: number;
  z: number;
  tx: number; // unit tangent X
  ty: number;
  tz: number; // unit tangent Z
  rx: number; // unit right X (perpendicular horizontal)
  rz: number; // unit right Z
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
  controlPoints: [number, number, number][]; // [x, y, z]
  bridgeRanges?: [number, number][]; // normalized t ranges [t0, t1]
  tunnelRanges?: [number, number][]; // normalized t ranges [t0, t1]
}

export interface RoadQueryResult {
  distance: number; // horizontal distance from road centerline
  halfWidth: number;
  elevation: number;
  kind: RoadKind;
  isOnRoad: boolean;
  isBridge: boolean;
  isTunnel: boolean;
  sample: RoadSamplePoint | null;
}

export interface LandmarkPoint {
  id: string;
  name: string;
  kind: 'fuel' | 'town' | 'showroom' | 'mountain_overlook' | 'bridge' | 'tunnel' | 'residential' | 'parking';
  x: number;
  y: number;
  z: number;
  yaw: number;
  radius: number;
}

const CELL_SIZE = 32;

/**
 * Connected multi-biome spline road network for Orizzonte Libero (4km x 4km):
 * - Grand Lakeside & Alpine Loop Highway (with Ponte del Lago Viaduct Bridge + Galleria Aquila Mountain Tunnel)
 * - Passo delle Aquile Winding Mountain Switchback Pass
 * - Centro Orizzonte Urban Town Streets & Plaza
 * - Collina Residenziale Hillside Villa Loop
 * - Val Verde Countryside Connector
 */
export class RoadNetwork {
  public readonly roads: RoadDefinition[] = [];
  public readonly samples: RoadSamplePoint[] = [];
  public readonly roadSampleLists = new Map<string, RoadSamplePoint[]>();
  public readonly landmarks: LandmarkPoint[] = [];

  private grid = new Map<number, RoadSamplePoint[]>();

  constructor() {
    this.defineNetwork();
    this.buildSamplesAndIndex();
    this.defineLandmarks();
  }

  private defineNetwork(): void {
    // 1. GRAND RING HIGHWAY — loops around Lake Orizzonte, crosses the Viaduct Bridge,
    // sweeps through Centro Orizzonte town, climbs foothills, passes through the Mountain Tunnel, and returns!
    this.roads.push({
      id: 'grand_highway',
      name: 'Strada Statale Orizzonte',
      kind: 'highway',
      width: 13.0,
      closed: true,
      controlPoints: [
        // Start straight through Centro Orizzonte southern waterfront (spawn area!)
        [-140, 7.2, 40],
        [0, 7.2, 40],
        [170, 7.2, 40],
        [320, 8.5, 25],
        // Sweeping east toward Collina Residenziale foothills
        [520, 14.0, -40],
        [720, 22.0, -180],
        [860, 32.0, -400],
        [840, 44.0, -680],
        // Climbing into Alpine foothills north-east
        [680, 56.0, -940],
        [420, 66.0, -1120],
        [120, 72.0, -1180],
        // Approaching Galleria Aquila Mountain Tunnel (piercing the northern Alpine ridge)
        [-180, 72.0, -1150],
        [-420, 70.0, -1080],
        [-640, 62.0, -940],
        // Descending western valley with sweeping views
        [-860, 46.0, -720],
        [-1020, 32.0, -440],
        [-1080, 22.0, -140],
        [-1020, 18.5, 160],
        // Approaching Ponte del Lago Viaduct Bridge spanning Lake Orizzonte!
        [-840, 18.0, 340],
        [-620, 18.0, 350],
        [-400, 14.0, 290],
        [-240, 8.2, 160],
      ],
      // Bridge spans the lake inlet on the western-southern segment
      bridgeRanges: [[0.82, 0.915]],
      // Tunnel pierces through the tall northern mountain spine
      tunnelRanges: [[0.47, 0.545]],
    });

    // 2. PASSO DELLE AQUILE — Thrilling high-altitude winding Alpine mountain pass with hairpins!
    this.roads.push({
      id: 'alpine_pass',
      name: 'Passo delle Aquile',
      kind: 'mountain',
      width: 9.6,
      closed: false,
      controlPoints: [
        // Junction off Grand Highway (NE foothills)
        [680, 56.0, -940],
        [540, 64.0, -820],
        [340, 74.0, -780],
        [190, 84.0, -880], // hairpin 1
        [240, 94.0, -1020],
        [50, 104.0, -980],
        [-110, 112.0, -840], // Summit overlook!
        [-280, 108.0, -740],
        [-430, 96.0, -830], // hairpin 2
        [-540, 82.0, -720],
        [-680, 66.0, -640],
        [-820, 48.0, -700],
        [-860, 46.0, -720], // Rejoins Grand Highway (NW descent)
      ],
    });

    // 3. CENTRO ORIZZONTE — Urban Boulevard & Town Grid
    this.roads.push({
      id: 'town_avenue',
      name: 'Corso Orizzonte',
      kind: 'urban',
      width: 11.0,
      closed: false,
      controlPoints: [
        [0, 7.2, 40],
        [0, 7.2, -70],
        [0, 7.5, -190],
        [95, 8.0, -240],
        [210, 8.2, -220],
        [260, 8.0, -110],
        [250, 7.6, 30],
      ],
    });

    // Cross street through town plaza & fuel station
    this.roads.push({
      id: 'town_cross',
      name: 'Via del Porto',
      kind: 'urban',
      width: 10.0,
      closed: false,
      controlPoints: [
        [-110, 7.2, -90],
        [0, 7.2, -90],
        [130, 7.5, -90],
        [260, 8.0, -90],
      ],
    });

    // 4. COLLINA RESIDENZIALE — Scenic Hillside Residential Neighbourhood Loop
    this.roads.push({
      id: 'residential_loop',
      name: 'Viale delle Ville',
      kind: 'residential',
      width: 8.8,
      closed: false,
      controlPoints: [
        [520, 14.0, -40],
        [630, 19.0, 90],
        [780, 26.0, 160],
        [920, 31.0, 70],
        [950, 30.0, -90],
        [860, 26.0, -210],
        [720, 22.0, -180],
      ],
    });

    // 5. VAL VERDE COUNTRYSIDE SCENIC ROAD — Southern rolling countryside & forest loop
    this.roads.push({
      id: 'countryside_road',
      name: 'Strada Val Verde',
      kind: 'mountain',
      width: 9.2,
      closed: false,
      controlPoints: [
        [320, 8.5, 25],
        [390, 11.0, 210],
        [520, 17.5, 420],
        [660, 23.0, 640],
        [460, 21.0, 840],
        [180, 16.0, 880],
        [-110, 14.0, 760],
        [-340, 13.5, 560],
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
      const stepDist = 4.0; // dense 4-meter spline spacing for silky smooth road elevation & banking
      const count = Math.max(24, Math.ceil(totalLen / stepDist));
      const list: RoadSamplePoint[] = [];

      for (let i = 0; i <= count; i++) {
        if (def.closed && i === count) break;
        const u = i / count;
        curve.getPointAt(u, tmpP);
        curve.getTangentAt(u, tmpT).normalize();

        // Horizontal right vector (tangent x up)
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

        // Insert into spatial hash cells covering road width + embankment margin
        const margin = def.width * 0.5 + 24;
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

  private defineLandmarks(): void {
    this.landmarks.push(
      {
        id: 'spawn_waterfront',
        name: 'Orizzonte Waterfront Promenade',
        kind: 'showroom',
        x: 0,
        y: 7.2,
        z: 40,
        yaw: -Math.PI * 0.5, // Facing east along Grand Highway toward Centro Orizzonte
        radius: 30,
      },
      {
        id: 'fuel_town',
        name: 'Orizzonte Eni Fuel Station',
        kind: 'fuel',
        x: 130,
        y: 7.4,
        z: 16,
        yaw: 0,
        radius: 22,
      },
      {
        id: 'town_plaza',
        name: 'Centro Orizzonte Plaza',
        kind: 'town',
        x: 120,
        y: 7.5,
        z: -140,
        yaw: 0,
        radius: 150,
      },
      {
        id: 'parking_waterfront',
        name: 'Lakeside Luxury Parking',
        kind: 'parking',
        x: -75,
        y: 7.2,
        z: 68,
        yaw: 0,
        radius: 28,
      },
      {
        id: 'residential_hills',
        name: 'Collina Residenziale',
        kind: 'residential',
        x: 790,
        y: 25.0,
        z: -10,
        yaw: 0,
        radius: 190,
      },
      {
        id: 'alpine_overlook',
        name: 'Passo delle Aquile Overlook & Fuel',
        kind: 'fuel',
        x: -110,
        y: 112.0,
        z: -840,
        yaw: 0.4,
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
        name: 'Galleria Aquila Tunnel',
        kind: 'tunnel',
        x: -290,
        y: 71.0,
        z: -1115,
        yaw: 0,
        radius: 110,
      }
    );
  }

  private hashCell(cx: number, cz: number): number {
    return ((cx + 4096) << 14) | (cz + 4096);
  }

  /**
   * Fast O(1) spatial-hash lookup of nearest road segment & elevation at world (x, z).
   */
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
        kind: 'highway',
        isOnRoad: false,
        isBridge: false,
        isTunnel: false,
        sample: null,
      };
    }

    const dist = Math.sqrt(bestDistSq);
    const halfW = bestSample.width * 0.5;
    return {
      distance: dist,
      halfWidth: halfW,
      elevation: bestSample.y,
      kind: bestSample.kind,
      isOnRoad: dist <= halfW + 0.65,
      isBridge: bestSample.kind === 'bridge' && dist <= halfW + 2.5,
      isTunnel: bestSample.kind === 'tunnel' && dist <= halfW + 3.5,
      sample: bestSample,
    };
  }

  /**
   * Checks whether (x, z) falls inside a flat town plaza / fuel station / parking pad.
   */
  queryFlatPad(x: number, z: number): { inside: boolean; blend: number; elevation: number; isAsphalt: boolean } {
    // Centro Orizzonte waterfront fuel station + town pad
    const pads = [
      { cx: 130, cz: 14, rx: 32, rz: 20, y: 7.2, asphalt: true }, // Town Fuel Station
      { cx: -75, cz: 66, rx: 34, rz: 20, y: 7.2, asphalt: true }, // Waterfront Parking Plaza
      { cx: 120, cz: -140, rx: 145, rz: 125, y: 7.4, asphalt: false }, // Urban Town Base Grade
      { cx: -110, cz: -840, rx: 28, rz: 22, y: 112.0, asphalt: true }, // Alpine Summit Overlook
    ];

    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      const nx = Math.abs(x - p.cx) / p.rx;
      const nz = Math.abs(z - p.cz) / p.rz;
      const d = Math.max(nx, nz);
      if (d <= 1.35) {
        const blend = d <= 1.0 ? 1.0 : 1.0 - (d - 1.0) / 0.35;
        const smooth = blend * blend * (3 - 2 * blend);
        return {
          inside: d <= 1.0,
          blend: smooth,
          elevation: p.y,
          isAsphalt: p.asphalt && d <= 0.96,
        };
      }
    }
    return { inside: false, blend: 0, elevation: 0, isAsphalt: false };
  }
}
